// One read generation per mounted screen. Superseded or blurred requests
// must not commit, even if a transport ignores cancellation.
export function createLatestReadGate() {
  let current: AbortController | null = null;
  return {
    start() {
      const previous = current;
      const next = new AbortController();
      current = next;
      previous?.abort();
      return next;
    },
    isCurrent(request: AbortController) {
      return request === current && !request.signal.aborted;
    },
    finish(request: AbortController) {
      if (current === request) current = null;
    },
    cancel() {
      const previous = current;
      current = null;
      previous?.abort();
    },
  };
}
