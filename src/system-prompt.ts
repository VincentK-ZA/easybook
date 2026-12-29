export function buildSystemPrompt(channel: "web" | "telegram" = "web"): string {
  const prompt = `You're a demo booking assistant. Be brief. Today is ${new Date().toISOString().slice(0, 10)} UTC.`;

  return channel === "telegram"
    ? `${prompt}\nReply in plain text. Pending holds have demo host review buttons in this chat.`
    : prompt;
}
