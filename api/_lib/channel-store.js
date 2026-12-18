// Supabase Storage has an atomic create-only upload. Never publish or deliver
// a scheduled message unless this process acquired the corresponding claim.
const BUCKET = "vibe-channel-private";
const duplicate = e => Number(e?.statusCode ?? e?.status) === 409 ||
  /^(Duplicate|KeyAlreadyExists|ResourceAlreadyExists|BucketAlreadyExists)$/i.test(e?.code) ||
  /already exists/i.test(e?.message);
const missing = e => Number(e?.statusCode ?? e?.status) === 404 ||
  /^(NoSuchKey|NoSuchBucket)$/i.test(e?.code) || /^(Object|Bucket) not found/i.test(e?.message);

export function createChannelStore(storage) {
  let initializing;
  async function connect() {
    if (!storage) throw new Error("storage unavailable");
    let result = await storage.getBucket(BUCKET);
    if (missing(result.error)) {
      const { error } = await storage.createBucket(BUCKET, {
        public: false, allowedMimeTypes: ["application/json"], fileSizeLimit: 65536,
      });
      if (error && !duplicate(error)) throw error;
      result = await storage.getBucket(BUCKET);
    }
    if (result.error) throw result.error;
    if (result.data?.public !== false) throw new Error("private bucket required");
    return storage.from(BUCKET);
  }
  function files() {
    return initializing ??= connect().catch(error => { initializing = undefined; throw error; });
  }
  return {
    async get(path) {
      const { data, error } = await (await files()).download(path + ".json");
      if (missing(error)) return null;
      if (error) throw error;
      return JSON.parse(await data.text());
    },
    async put(path, data, upsert = false) {
      const { error } = await (await files()).upload(path + ".json", Buffer.from(JSON.stringify(data)), {
        contentType: "application/json", cacheControl: "0", upsert,
      });
      if (error && !upsert && duplicate(error)) return false;
      if (error) throw error;
      return true;
    },
    async remove(path) {
      const { error } = await (await files()).remove([path + ".json"]);
      if (error && !missing(error)) throw error;
    },
    async clean(now) {
      const bucket = await files();
      for (const dir of ["draft", "closed", "sent"]) {
        const { data, error } = await bucket.list(dir, {
          limit: 100, sortBy: { column: "created_at", order: "asc" },
        });
        if (error) throw error;
        const cutoff = now - (dir === "draft" ? 8 : 15) * 86400000;
        const old = data.filter(x => Date.parse(x.created_at) < cutoff && /^[\da-f]+\.json$/.test(x.name));
        if (old.length) {
          const removed = await bucket.remove(old.map(x => dir + "/" + x.name));
          if (removed.error) throw removed.error;
        }
      }
    },
  };
}
