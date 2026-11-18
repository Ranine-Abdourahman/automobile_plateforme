export type RetryDelayOptions = {
  baseSeconds: number;
  maxSeconds: number;
};

/** Exponential back-off: the base delay after the first failure, doubled after each further one. */
export function retryDelaySeconds(attempt: number, options: RetryDelayOptions): number {
  const exponent = Math.max(0, attempt - 1);
  return Math.min(options.maxSeconds, options.baseSeconds * 2 ** exponent);
}
