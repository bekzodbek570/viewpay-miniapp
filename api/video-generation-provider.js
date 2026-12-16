export async function generateStoryVideo({ prompt, adapter }) {
  if (typeof adapter?.generate !== "function") {
    throw new Error(
      "Video API adapteri ulanmagan. Tanlangan provayder uchun generate({ prompt, aspectRatio: '9:16' }) adapterini ulang."
    );
  }
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("Video yaratish prompti kiritilmagan.");
  }
  return adapter.generate({ prompt: prompt.trim(), aspectRatio: "9:16" });
}
