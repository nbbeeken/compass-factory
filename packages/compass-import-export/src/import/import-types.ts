import type { Document } from 'bson';
import type { BulkWriteOperationError } from 'mongodb';

import type { DataService } from '@mongodb-js/mongodb-data-service';

export type ImportOptions = {
  dataService: Pick<DataService, 'bulkWrite' | 'insertOne'>;
  ns: string;
  abortSignal?: AbortSignal;
  progressCallback?: (progress: ImportProgress) => void;
  errorCallback?: (error: ErrorJSON) => void;
  stopOnErrors?: boolean;
};

export type ImportResult = {
  aborted?: boolean;
  docsWritten: number;
  docsProcessed: number;
  docsErrored: number;
  biggestDocSize: number;
  hasUnboundArray: boolean;
};

export type ImportError = Error & {
  result?: ImportResult;
};

export type ErrorJSON = {
  name: string;
  message: string;
  index?: number;
  code?: string | number;
  op?: BulkWriteOperationError['op'];
  errInfo?: Document;
  numErrors?: number;
};

export type ImportProgress = {
  bytesProcessed: number;
  docsProcessed: number;
  docsWritten: number;
};
