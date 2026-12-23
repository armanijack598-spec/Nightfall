import { generateArenaLayoutAsync } from "./mapGenerator";

self.onmessage = async (event) => {
  const { id } = event.data || {};
  if (id == null) return;
  try {
    const layout = await generateArenaLayoutAsync();
    self.postMessage({ id, ok: true, layout });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error?.message || "Arena generation failed.",
    });
  }
};
