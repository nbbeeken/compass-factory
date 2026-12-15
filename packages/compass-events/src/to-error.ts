/**
 * Turns any thrown or rejected value into an `Error`. Errors are returned
 * unchanged; anything else is wrapped, with the original kept as `cause`.
 */
export function toError(value: unknown): Error {
  // Safari's Error.isError returns false for DOMException
  // (https://webkit.org/b/292727), which would wrap every AbortError
  if (Error.isError(value) || value instanceof Error) return value;
  const message =
    typeof value === 'string'
      ? value
      : typeof (value as { message?: unknown } | null)?.message === 'string'
        ? (value as { message: string }).message
        : `Non-error value thrown: ${String(value)}`;
  return new Error(message, { cause: value });
}
