let worker = null;
let nextRequestId = 1;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./mapGeneration.worker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (event) => {
    const { id, ok, layout, error } = event.data || {};
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    if (ok) request.resolve(layout);
    else request.reject(new Error(error || "Arena generation failed."));
  };
  worker.onerror = (event) => {
    const error = new Error(event.message || "The arena background worker failed.");
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export function generateArenaLayoutInWorker() {
  return new Promise((resolve, reject) => {
    const id = nextRequestId++;
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ id });
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}
