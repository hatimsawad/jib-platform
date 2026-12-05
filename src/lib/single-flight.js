export function createSingleFlight() {
  let inFlight = null;

  return function runOnce(task) {
    if (typeof task !== "function") {
      return Promise.reject(new TypeError("A task function is required"));
    }
    if (inFlight) return inFlight;

    const pending = Promise.resolve().then(task);
    const wrapped = pending.finally(() => {
      if (inFlight === wrapped) inFlight = null;
    });
    inFlight = wrapped;
    return wrapped;
  };
}
