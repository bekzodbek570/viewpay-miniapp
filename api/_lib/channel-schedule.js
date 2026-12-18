import { makeSuggestions } from "./channel-suggestions.js";

const moscow = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23", minute: "2-digit",
});

export function timeSlot(now) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    moscow.formatToParts(now).map(part => [part.type, part.value])
  );
  const minutes = Number(hour) * 60 + Number(minute);
  const morning = minutes < 14 * 60;
  const target = morning ? 10 : 18;
  return {
    id: year + month + day + target,
    offset: minutes - target * 60,
    index: Date.UTC(+year, +month - 1, +day) / 86400000 * 2 + (morning ? 0 : 1),
    morning,
  };
}

export function createSchedule({ store, deliver, suggest = makeSuggestions, clock = Date.now }) {
  let busy = false, prepared, finished, timer;
  let ready = false;
  const started = clock();
  async function enabled() {
    const config = await store.get("schedule");
    if (typeof config?.paused !== "boolean") throw new Error("Missing delivery settings");
    return !config.paused;
  }
  async function init() {
    if (!await store.get("schedule")) await store.put("schedule", { paused: false });
    const active = await enabled();
    ready = true;
    console.info("[Kanal] Private schedule ready 10:00 18:00 Europe/Moscow", active ? "enabled" : "paused");
  }
  async function tick() {
    const slot = timeSlot(clock());
    // A fresh instance without a shared ledger cannot safely replay an earlier slot.
    if (store.localOnly && slot.offset >= 0 && timeSlot(started).id === slot.id && timeSlot(started).offset >= 0) return;
    // Prepare four minutes ahead. Allow a short catch-up on restarts, never a backlog.
    if (busy || slot.offset < -4 || slot.offset >= 15 || finished === slot.id ||
        (slot.offset < 0 && prepared === slot.id)) return;
    busy = true;
    try {
      if (!await enabled()) {
        if (slot.offset >= 0) finished = slot.id;
        return;
      }
      const sent = "sent/" + slot.id;
      const key = "draft/" + slot.id;
      if (await store.get(sent)) { finished = slot.id; return; }
      let packet = await store.get(key);
      if (!packet) {
        packet = { created: clock(), items: await suggest(slot) };
        if (!await store.put(key, packet)) packet = await store.get(key);
        if (!packet) return;
      }
      prepared = slot.id;
      const current = timeSlot(clock());
      if (current.id !== slot.id || current.offset < 0 || current.offset >= 15 || !await enabled()) return;
      if (!await store.put(sent, { at: clock() })) { finished = slot.id; return; }
      try {
        await deliver(slot.id, packet);
      } catch (error) {
        // A timeout may already have delivered. Retry only explicit Telegram rejections.
        if (error.telegramRejected && current.offset < 3) await store.remove(sent);
        throw error;
      }
      finished = slot.id;
      console.info("[Kanal] Private suggestions delivered", slot.id);
      if (slot.morning) await store.clean(clock());
    } finally { busy = false; }
  }
  async function run() {
    try {
      if (!ready) await init();
      await tick();
    } catch (error) {
      console.warn("[Kanal] Schedule check failed", error.statusCode || error.status || error.name);
    } finally {
      timer = setTimeout(run, 60050 - clock() % 60000);
      timer.unref();
    }
  }
  return {
    init, tick, enabled,
    start() { if (!timer) { timer = true; void run(); } },
    get ready() { return ready; },
    async pause(paused) {
      await store.put("schedule", { paused }, true);
    },
  };
}
