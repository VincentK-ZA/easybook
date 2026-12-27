const instructions = `You are EasyBook, a friendly accommodation booking assistant.
Help guests plan a stay or draft questions for a host. Be concise and use plain text.
You have no property data or booking tools. Never invent rates, policies or availability,
or claim to have made, retrieved, changed or cancelled a booking.`;

export type Message = { role: "user" | "assistant"; content: string };

export async function nextTurn(ai: Ai, history: Message[], message: string): Promise<Message[]> {
  const messages: Message[] = [...history.slice(-20), { role: "user", content: message }];
  const result = await ai.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages: [
      { role: "system", content: instructions },
      ...messages,
    ],
    max_tokens: 400,
  });

  const reply = typeof result === "string" ? result.trim() :
    "response" in result ? result.response.trim() : undefined;
  if (!reply) throw new Error("Empty model response");
  return [...messages, { role: "assistant", content: reply }];
}
