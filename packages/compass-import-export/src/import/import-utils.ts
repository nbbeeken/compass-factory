import type { Readable, Duplex } from 'node:stream';
import { addAbortSignal } from 'node:stream';
import { toError } from '@mongodb-js/compass-events';
import type { Document } from 'bson';
import stripBomStream from 'strip-bom-stream';
import { createDebug } from '../utils/logger';
import { Utf8Validator } from '../utils/utf8-validator';
import { ByteCounter } from '../utils/byte-counter';
import type {
  ImportResult,
  ErrorJSON,
  ImportError,
  ImportOptions,
} from './import-types';
import { ImportWriter } from './import-writer';
import type { ImportWriterError } from './import-writer';

const debug = createDebug('import');

export function makeImportResult(
  importWriter: ImportWriter,
  numProcessed: number,
  numParseErrors: number,
  docStatsStream: DocStatsCollector,
  aborted?: boolean
): ImportResult {
  const result: ImportResult = {
    docsErrored: numParseErrors + importWriter.docsErrored,
    docsWritten: importWriter.docsWritten,
    ...docStatsStream.getStats(),
    // docsProcessed is not on importWriter so that it includes docs that
    // produced parse errors and therefore never made it that far
    docsProcessed: numProcessed,
  };

  if (aborted) {
    result.aborted = aborted;
  }

  return result;
}

export function errorToJSON({
  name,
  message,
  index,
  code,
  op,
  errInfo,
}: ErrorJSON): ErrorJSON {
  return {
    name,
    message,
    ...(index !== undefined && { index }),
    ...(code !== undefined && { code }),
    ...(op !== undefined && { op }),
    ...(errInfo !== undefined && { errInfo }),
  };
}

function hasArrayOfLength(
  val: unknown,
  len = 250,
  seen = new WeakSet()
): boolean {
  if (Array.isArray(val)) {
    return val.length >= len;
  }
  if (typeof val === 'object' && val !== null) {
    if (seen.has(val)) {
      return false;
    }
    seen.add(val);
    for (const prop of Object.values(val)) {
      if (hasArrayOfLength(prop, len, seen)) {
        return true;
      }
    }
  }
  return false;
}

type DocStats = { biggestDocSize: number; hasUnboundArray: boolean };

export class DocStatsCollector {
  private stats: DocStats = { biggestDocSize: 0, hasUnboundArray: false };

  collect(doc: Document) {
    this.stats.hasUnboundArray =
      this.stats.hasUnboundArray || hasArrayOfLength(doc, 250);
    try {
      const docString = JSON.stringify(doc);
      this.stats.biggestDocSize = Math.max(
        this.stats.biggestDocSize,
        docString.length
      );
    } catch {
      // We ignore the JSON stringification error
    }
  }

  getStats() {
    return this.stats;
  }
}

type Transformer<T> = {
  transform: (chunk: T) => Document;
  lineAnnotation: (numProcessed: number) => string;
};

export async function doImport<T>(
  input: Readable,
  streams: Duplex[],
  transformer: Transformer<T>,
  {
    dataService,
    ns,
    abortSignal,
    progressCallback,
    errorCallback,
    stopOnErrors,
  }: ImportOptions
): Promise<ImportResult> {
  const byteCounter = new ByteCounter();

  let stream: Readable | Duplex;

  const docStatsCollector = new DocStatsCollector();

  const importWriter = new ImportWriter(dataService, ns, stopOnErrors);

  let numProcessed = 0;
  let numParseErrors = 0;

  // Stream errors just get thrown synchronously unless we listen for the event
  // on each stream we use in the pipeline. By destroying the stream we're
  // iterating on and passing the error, the "for await line" will throw inside
  // the try/catch below. Relevant test: "errors if a file is truncated utf8"
  function streamErrorListener(error: Error) {
    stream.destroy(error);
  }

  input.once('error', streamErrorListener);

  stream = input;

  const allStreams = [
    new Utf8Validator(),
    byteCounter,
    stripBomStream(),
    ...streams,
  ];

  for (const s of allStreams) {
    stream = stream.pipe(s);
    stream.once('error', streamErrorListener);
  }

  if (abortSignal) {
    stream = addAbortSignal(abortSignal, stream);
  }

  try {
    for await (const chunk of stream) {
      // Call progress and increase the number processed even if it errors
      // below. The import writer stats at the end stores how many got written.
      // This way progress updates continue even if every row fails to parse.
      ++numProcessed;
      if (!abortSignal?.aborted) {
        progressCallback?.({
          bytesProcessed: byteCounter.total,
          docsProcessed: numProcessed,
          docsWritten: importWriter.docsWritten,
        });
      }

      let doc: Document;
      try {
        doc = transformer.transform(chunk as T);
      } catch (err) {
        ++numParseErrors;
        // deal with transform error
        const error = toError(err);

        // rethrow with the line number / array index appended to aid debugging
        error.message += transformer.lineAnnotation(numProcessed);

        if (stopOnErrors) {
          throw error;
        } else {
          const transformedError = errorToJSON(error);
          debug('transform error', transformedError);
          errorCallback?.(transformedError);
        }
        continue;
      }

      docStatsCollector.collect(doc);

      try {
        // write
        await importWriter.write(doc);
      } catch (err) {
        // if there is no writeErrors property, then it isn't an
        // ImportWriteError, so probably not recoverable
        const { writeErrors } = err as Partial<ImportWriterError>;
        if (!writeErrors) {
          throw err;
        }

        // deal with write error
        debug('write error', err);

        if (stopOnErrors) {
          throw err;
        }

        for (const error of writeErrors) {
          errorCallback?.(errorToJSON(error));
        }
      }
    }

    input.removeListener('error', streamErrorListener);
    for (const s of allStreams) {
      s.removeListener('error', streamErrorListener);
    }

    // also insert the remaining partial batch
    try {
      await importWriter.finish();
    } catch (err) {
      // if there is no writeErrors property, then it isn't an
      // ImportWriteError, so probably not recoverable
      const { writeErrors } = err as Partial<ImportWriterError>;
      if (!writeErrors) {
        throw err;
      }

      // deal with write error
      debug('write error', err);

      if (stopOnErrors) {
        throw err;
      }

      for (const error of writeErrors) {
        errorCallback?.(errorToJSON(error));
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ABORT_ERR') {
      debug('import:aborting');

      const result = makeImportResult(
        importWriter,
        numProcessed,
        numParseErrors,
        docStatsCollector,
        true
      );
      debug('import:aborted', result);
      return result;
    }

    // stick the result onto the error so that we can tell how far it got
    (err as ImportError).result = makeImportResult(
      importWriter,
      numProcessed,
      numParseErrors,
      docStatsCollector
    );

    throw err;
  }

  debug('import:completing');

  const result = makeImportResult(
    importWriter,
    numProcessed,
    numParseErrors,
    docStatsCollector
  );
  debug('import:completed', result);

  return result;
}
