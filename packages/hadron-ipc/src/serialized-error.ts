import v8 from 'node:v8';
import { toError } from '@mongodb-js/compass-events';

type SerializedError = { $$error: Error & { statusCode?: number } };

function pickSerializeableProperties(o: object) {
  return Object.fromEntries(
    Object.getOwnPropertyNames(o)
      .map((p) => {
        const value: unknown = Reflect.get(o, p);
        try {
          // If we can't serialize something, it will mess up with the error we
          // get on another side, ignore those properties
          v8.serialize(value);
          return [p, value];
        } catch {
          return false;
        }
      })
      .filter((p): p is [string, unknown] => {
        return !!p;
      })
  );
}

// We are serializing errors to get a better error shape on the other end, ipc
// will only preserve message from the original error. See
// https://github.com/electron/electron/issues/24427
export function serializeErrorForIpc(err: unknown): SerializedError {
  const error = toError(err);
  // toError wraps non-Error objects (moving them under `cause`), but their own
  // properties (e.g. `code`) should still end up on the deserialized error
  const source = typeof err === 'object' && err !== null ? err : error;
  return {
    $$error: {
      // We serialize all the own properties as properties for the Error and then
      // cherry-pick name, message and stack, since those are properties that we
      // want to have even if they are not own props.
      ...pickSerializeableProperties(source),
      name: error.name,
      message: error.message,
      stack: error.stack,
    },
  };
}

export function deserializeErrorFromIpc({ $$error: err }: SerializedError) {
  const { message, ...rest } = err;
  const e = new Error(message);

  Object.assign(e, rest);
  return e;
}

export function isSerializedError(err: unknown): err is { $$error: Error } {
  return (
    err !== null && typeof err === 'object' && '$$error' in err && !!err.$$error
  );
}
