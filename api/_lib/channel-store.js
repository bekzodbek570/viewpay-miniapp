import { link, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Supabase Storage has an atomic create-only upload. Never publish or deliver
// a scheduled message unless this process acquired the corresponding claim.
const BUCKET = "vibe-channel-private";
const duplicate = e => Number(e?.statusCode ?? e?.status) === 409 ||
  /^(Duplicate|KeyAlreadyExists|ResourceAlreadyExists|BucketAlreadyExists)$/i.test(e?.code) ||
  /already exists/i.test(e?.message);
const missing = e => Number(e?.statusCode ?? e?.status) === 404 ||
  /^(NoSuchKey|NoSuchBucket)$/i.test(e?.code) || /^(Object|Bucket) not found/i.test(e?.message);

export function createChannelStore(storage, bucketName = BUCKET, fileSizeLimit = 65536) {
  let initializing;
  async function connect() {
    if (!storage) throw new Error("storage unavailable");
    // A missing bucket is not always returned as a typed 404 by the Storage gateway.
    async function lookup() {
      const { data, error } = await storage.listBuckets();
      if (error) throw error;
      return data.find(b => b.name === bucketName);
    }
    let bucket = await lookup();
    if (!bucket) {
      const { error } = await storage.createBucket(bucketName, {
        public: false, allowedMimeTypes: ["application/json"], fileSizeLimit,
      });
      if (error && !duplicate(error)) throw error;
      bucket = await lookup();
    }
    if (bucket?.public !== false) throw new Error("private bucket required");
    return storage.from(bucketName);
  }
  function files() {
    return initializing ??= connect().catch(error => { initializing = undefined; throw error; });
  }
  return {
    async get(path) {
      const bucket = await files();
      const { data, error } = await bucket.download(path + ".json");
      if (missing(error)) return null;
      if (error?.name === "StorageUnknownError") {
        const parts = path.split("/");
        const name = parts.pop() + ".json";
        const listing = await bucket.list(parts.join("/"), { search: name });
        if (!listing.error && !listing.data.some(item => item.name === name)) return null;
      }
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
    async removeMany(paths) {
      if(!paths.length)return;
      const {error}=await (await files()).remove(paths.map(path=>path+".json"));
      if(error&&!missing(error))throw error;
    },
    async moderationNetworkList(offset=0,limit=100,expiredFirst=false){
      if(!Number.isSafeInteger(offset)||offset<0||offset>10025||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid pagination');
      const bucket=await files(),{data,error}=await bucket.list('moderation/ip-blocks',{offset,limit,sortBy:{column:'updated_at',order:expiredFirst?'asc':'desc'}});
      if(error)throw error;
      return (data||[]).map(x=>({name:x.name,updatedAt:x.updated_at||x.created_at||null}));
    },
    async moderationList(offset=0,limit=25,expiredFirst=false,blocked=false){
      if(!Number.isSafeInteger(offset)||offset<0||offset>10025||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid pagination');
      const dir=blocked?'moderation/blocked':'moderation/activity',bucket=await files();
      const {data,error}=await bucket.list(dir,{offset,limit,sortBy:{column:'updated_at',order:expiredFirst?'asc':'desc'}});
      if(error)throw error;
      return (data||[]).map(x=>({name:x.name,updatedAt:x.updated_at||x.created_at||null}));
    },
    async supportList(prefix,offset,limit){
      if((prefix!==''&&!/^[a-f0-9]{32}-$/.test(prefix))||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('Invalid support pagination');
      const bucket=await files();
      const {data,error}=await bucket.list('website/support/tickets',{...(prefix?{search:prefix}:{}),offset,limit,sortBy:{column:'created_at',order:'desc'}});
      if(error)throw error;
      return (data||[]).map(x=>x.name).filter(name=>/^[a-f0-9]{32}-[a-f0-9]{32}\.json$/.test(name)&&name.startsWith(prefix)).map(name=>name.slice(0,-5));
    },
    async adsList(prefix,offset,limit){
      if((prefix!==''&&!/^[a-f0-9]{32}-$/.test(prefix))||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('Invalid ads pagination');
      const bucket=await files();
      const {data,error}=await bucket.list('website/ads/orders',{...(prefix?{search:prefix}:{}),offset,limit,sortBy:{column:'created_at',order:'desc'}});
      if(error)throw error;
      return (data||[]).map(x=>x.name).filter(name=>/^[a-f0-9]{32}-[a-f0-9]{32}\.json$/.test(name)&&name.startsWith(prefix)).map(name=>name.slice(0,-5));
    },
    async referralList(dir,offset=0,limit=100,sort='name'){
      if(!/^(?:members|admin-users\/registration-(?:website|telegram)|website\/service-stats|website\/vcoin\/gift-requests|website\/live-push\/subscriptions|referrals\/joins(?:\/(?:[0-9]{5,15}|vibe_[a-f0-9]{32}))?)$/.test(dir))throw Error('Invalid referral namespace');
      if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error('Invalid pagination');
      const bucket=await files();
      const {data,error}=await bucket.list(dir,{limit,offset,sortBy:{column:sort==='created_at'?'created_at':'name',order:sort==='created_at'?'desc':'asc'}});
      if(error)throw error;
      return (data||[]).map(x=>({name:x.name,createdAt:x.created_at||null}));
    },
    async directRooms(deviceId) {
      const valid=id=>typeof id==='string'&&/^[0-9A-HJKMNP-TV-Z]{16}$/.test(id);
      if(!valid(deviceId))throw Error('Invalid device');
      const bucket=await files(),peers=new Set(),root='direct/rooms';
      // Each room is stored exactly as /<lower ID>/<higher ID>. Read the
      // first-member folder directly and search for the second ID inside
      // smaller first-member folders, without returning any unrelated ID.
      async function list(path,search,offset=0){
        const {data,error}=await bucket.list(path,{...(search?{search}:{}),limit:100,offset,sortBy:{column:'name',order:'asc'}});
        if(error)throw error;return data||[];
      }
      for(let offset=0;offset<500;offset+=100){
        const page=await list(root+'/'+deviceId,null,offset);
        for(const item of page)if(valid(item.name)&&item.name>deviceId)peers.add(item.name);
        if(page.length<100)break;
      }
      // Bound the legacy repair to 500 folders. Normal operations use the
      // per-device inbox, not a bucket scan.
      for(let offset=0;offset<500;offset+=100){
        const page=await list(root,null,offset);
        const smaller=page.filter(item=>valid(item.name)&&item.name<deviceId);
        for(let i=0;i<smaller.length;i+=8){
          await Promise.all(smaller.slice(i,i+8).map(async item=>{
            const result=await list(root+'/'+item.name,deviceId);
            if(result.some(entry=>entry.name===deviceId))peers.add(item.name);
          }));
        }
        if(page.length<100||page.some(item=>valid(item.name)&&item.name>=deviceId))break;
      }
      return [...peers];
    },
    async cleanSessions(cutoff) {
      const bucket=await files(),dir='website/sessions';
      const {data,error}=await bucket.list(dir,{limit:100,sortBy:{column:'created_at',order:'asc'}});
      if(error)throw error;
      const expired=data.filter(x=>/^[a-f0-9]{64}\.json$/.test(x.name)&&Date.parse(x.created_at)<cutoff);
      if(expired.length){
        const {error}=await bucket.remove(expired.map(x=>dir+'/'+x.name));
        if(error)throw error;
      }
    },
    async pendingUploads() {
      const {data,error}=await (await files()).list('pending',{limit:100,sortBy:{column:'created_at',order:'asc'}});
      if(error)throw error;
      return data.filter(x=>/^[A-Za-z0-9_-]+\.json$/.test(x.name)).map(x=>'pending/'+x.name.slice(0,-5));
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

// For the single Railway bot instance when Storage cannot be initialized.
// Data stays outside the web root. No partially written draft can be served.
export function privateDiskStore(root = join(tmpdir(), "vibe-channel-private")) {
  function file(path) {
    if (!/^(schedule|(?:sent|draft|closed)\/[0-9a-f]{10,20})$/.test(path)) throw new Error("Invalid record");
    return join(root, path.replace("/", "-") + ".json");
  }
  return {
    localOnly: true,
    async get(path) {
      try { return JSON.parse(await readFile(file(path), "utf8")); }
      catch (error) { if (error.code === "ENOENT") return null; throw error; }
    },
    async put(path, data, upsert = false) {
      const target = file(path);
      await mkdir(root, { mode: 0o700, recursive: true });
      const pending = join(root, "." + randomUUID());
      await writeFile(pending, JSON.stringify(data), { flag: "wx", mode: 0o600 });
      try {
        if (upsert) await rename(pending, target);
        else await link(pending, target);
        return true;
      } catch (error) {
        if (!upsert && error.code === "EEXIST") return false;
        throw error;
      } finally { await unlink(pending).catch(() => {}); }
    },
    async remove(path) {
      try { await unlink(file(path)); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
    },
    async clean(now) {
      for (const name of await readdir(root)) {
        const match = /^(sent|draft|closed)-([a-f0-9]{10,20})\.json$/.exec(name);
        if (!match) continue;
        const path = match[1] + "/" + match[2];
        const meta = await stat(file(path)).catch(() => null);
        if (meta && now - meta.mtimeMs > (match[1] === "draft" ? 8 : 15) * 86400000) await this.remove(path);
      }
    },
  };
}

// Choose a single store at startup. Never retry a failed publication against a
// different claim ledger. A shared store takes priority on the next deployment.
export function selectChannelStore(candidates, fallback = privateDiskStore) {
  let chosen, selection;
  async function check(store) {
    if (!await store.get("schedule")) await store.put("schedule", { paused: false });
    if (typeof (await store.get("schedule"))?.paused !== "boolean") throw new Error("Invalid schedule");
    return store;
  }
  async function select() {
    for (const candidate of candidates) {
      try {
        chosen = await check(candidate);
        console.info("[Kanal] Private storage verified on Supabase");
        return chosen;
      } catch (error) {
        console.warn("[Kanal] Private storage unavailable", error.name, error.status ?? "",
          error.originalError?.name ?? "", error.originalError?.cause?.code ?? "");
      }
    }
    chosen = await check(fallback());
    console.info("[Kanal] Private storage verified on local disk");
    return chosen;
  }
  const ready = () => selection ??= select().catch(error => { selection = null; throw error; });
  return {
    get localOnly() { return chosen?.localOnly === true; },
    async get(...args) { return (await ready()).get(...args); },
    async put(...args) { return (await ready()).put(...args); },
    async remove(...args) { return (await ready()).remove(...args); },
    async clean(...args) { return (await ready()).clean(...args); },
  };
}
