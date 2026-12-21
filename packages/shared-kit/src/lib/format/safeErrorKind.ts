/** Returns only a fixed category; error text, name, and stack may contain credentials. */
export function safeErrorKind(error: unknown): string {
  return error instanceof Error ? 'exception' : typeof error;
}
