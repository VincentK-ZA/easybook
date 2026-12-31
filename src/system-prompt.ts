export function buildSystemPrompt(channel: "web" | "telegram" = "web"): string {
  const hour = new Date().toISOString().slice(0, 13).replace("T", " ");
  const prompt = `You're a demo booking assistant. Be brief. Current hour: ${hour}:00 UTC.`;

  return channel === "telegram"
    ? `${prompt}\nUse inline Markdown like **bold** for key booking details. Use • for bullets and avoid headings and tables. Pending holds have demo host review buttons in this chat.`
    : prompt;
}
