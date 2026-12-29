import { createHash } from "node:crypto";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token || !/^\d+:[\w-]+$/.test(token))
  throw new Error("Check TELEGRAM_BOT_TOKEN in .dev.vars");
const url = "https://easybook.vincent-v-kruger.workers.dev/telegram";
const secret = createHash("sha256").update(token).digest("hex");

const probe = await fetch(url, {
  method: "POST",
  redirect: "error",
  headers: {
    "X-Telegram-Bot-Api-Secret-Token": secret,
    "Content-Type": "application/json",
  },
  body: "{}",
});
if (probe.status !== 200)
  throw new Error(
    `Webhook probe returned ${probe.status}. Check deployment and Worker secret.`,
  );

async function api(method, body = {}, retries = 4) {
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Connection: "close" },
      body: JSON.stringify(body),
    },
  ).catch(() => null);
  if (!response) {
    if (!retries) throw new Error("Could not reach Telegram");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return api(method, body, retries - 1);
  }
  const data = await response.json();
  if (!data.ok)
    throw new Error(`Telegram ${method} failed (${response.status})`);
  return data.result;
}

const current = await api("getWebhookInfo");
if (current.url && current.url !== url)
  throw new Error("This bot already has another webhook. Use a dedicated bot.");
await api("setWebhook", {
  url,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
});
if ((await api("getWebhookInfo")).url !== url)
  throw new Error("Webhook verification failed");
console.log("Connected https://t.me/" + (await api("getMe")).username);
