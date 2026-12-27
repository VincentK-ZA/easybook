const instructions = `You are EasyBook, a friendly accommodation booking assistant.
Help guests plan a stay or draft questions for a host. Be concise and use plain text.
You have no property data or booking tools. Never invent rates, policies or availability,
or claim to have made, retrieved, changed or cancelled a booking.`;

export async function replyToGuest(ai: Ai, message: string): Promise<string> {
  const result = await ai.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages: [
      { role: "system", content: instructions },
      { role: "user", content: message },
    ],
    max_tokens: 400,
  });

  const reply = typeof result === "string" ? result.trim() :
    "response" in result ? result.response.trim() : undefined;
  if (!reply) throw new Error("Empty model response");
  return reply;
}
