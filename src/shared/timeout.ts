/** A signal that aborts after `ms`, so a request stalled across sleep or a network change fails instead of hanging. Undefined where the browser has no AbortSignal.timeout. */
export function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined;
}
