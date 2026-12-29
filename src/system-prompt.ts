export function buildSystemPrompt(channel: "web" | "telegram" = "web"): string {
  const prompt = `You're a demo booking assistant. Be brief. Today is ${new Date().toISOString().slice(0, 10)} UTC.`;

  return channel === "telegram"
    ? `${prompt}\nUse inline Markdown like **bold** for key booking details. Use • for bullets and avoid headings and tables. Pending holds have demo host review buttons in this chat.`
    : prompt;
}
