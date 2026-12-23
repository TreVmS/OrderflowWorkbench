// WebKit suspends requestAnimationFrame while the first app window is hidden.
// React can use it to reveal a streamed server fragment during initial load.
// Keep that first reveal moving, without keeping background animations awake.
(() => {
  if (!document.hidden) return;
  const nativeRequest = window.requestAnimationFrame;
  const nativeCancel = window.cancelAnimationFrame;
  const frameTimers = new Set();
  let active = true;
  const request = (callback) => {
    if (!active || !document.hidden) return nativeRequest.call(window, callback);
    const id = -window.setTimeout(() => {
      frameTimers.delete(id);
      callback(performance.now());
    }, 16);
    frameTimers.add(id);
    return id;
  };
  const cancel = (id) => {
    if (frameTimers.delete(id)) window.clearTimeout(-id);
    else nativeCancel.call(window, id);
  };
  const restore = () => {
    active = false;
    if (window.requestAnimationFrame === request) window.requestAnimationFrame = nativeRequest;
    // Leave cancellation installed only until the outstanding timer IDs drain.
    if (frameTimers.size === 0) {
      if (window.cancelAnimationFrame === cancel) window.cancelAnimationFrame = nativeCancel;
    } else {
      window.setTimeout(restore, 18);
    }
  };
  window.requestAnimationFrame = request;
  window.cancelAnimationFrame = cancel;
  window.addEventListener("load", () => window.setTimeout(restore, 250), { once: true });
  window.setTimeout(restore, 4000);
})();
