import { createHmac, createPublicKey, timingSafeEqual, verify } from "node:crypto";

// https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
const publicKey = createPublicKey({
  key: Buffer.from("302a300506032b6570032100" +
    "e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d", "hex"),
  format: "der", type: "spki",
});

export function verifyTelegramInitData(data, token) {
  return checkLaunch(data, token) === "OK";
}

export function checkLaunch(data, token) {
  if (typeof data !== "string" || !token?.trim()) return "MISSING";
  const params = new URLSearchParams(data);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length ||
      keys.some(k => !/^\w+$/.test(k) || /[\r\n]/.test(params.get(k)))) return "FORMAT";
  const date = Number(params.get("auth_date"));
  const now = Date.now()/1000;
  if (!Number.isSafeInteger(date) || date <= 0) return "FORMAT";
  if (date > now+60) return "CLOCK";
  if (date < now-86400) return "EXPIRED";
  const hash = params.get("hash");
  params.delete("hash");
  params.sort();
  const lines = () => [...params].map(([k,v]) => k+"="+v).join("\n");
  if (/^[0-9a-f]{64}$/i.test(hash || "")) {
    const secret = createHmac("sha256","WebAppData").update(token.trim()).digest();
    const expected = createHmac("sha256",secret).update(lines()).digest();
    if (timingSafeEqual(expected, Buffer.from(hash,"hex"))) return "OK";
  }
  // Independent Telegram signature binds the same fields, bot ID and timestamp.
  const signature = params.get("signature");
  const botId = token.trim().match(/^(\d+):/)?.[1];
  if (!botId || !signature || !/^[\w-]{86}(?:==)?$/.test(signature)) return "HASH";
  params.delete("signature");
  const message = botId + ":WebAppData\n" + lines();
  return verify(null, Buffer.from(message), publicKey, Buffer.from(signature,"base64url")) ? "OK" : "SIGNATURE";
}

export function launchMessage(code) {
  const hint = {
    EXPIRED: "Telegram sessiyasi tugagan.",
    CLOCK: "Sessiya va server vaqti mos emas.",
    FORMAT: "Telegram ma’lumoti to‘liq emas.",
    MISSING: "Telegram orqali kiring.",
    HASH: "Bot imzosi tasdiqlanmadi.",
    SIGNATURE: "Telegram imzosi shu botga mos kelmadi."
  };
  return (hint[code] || "Kirish tasdiqlanmadi.") + " [" + code + "]";
}
