export async function routeChat(request: Request, respond: (token: string, message: string) => Promise<string>) {
  if (new URL(request.url).pathname !== "/chat") {
    return new Response(null, { status: 404 });
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const message = (await request.text()).trim();
  if (!message || message.length > 2000) {
    return new Response("Enter a message of up to 2,000 characters.", { status: 400 });
  }

  const token = request.headers.get("X-Chat") ?? crypto.randomUUID();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token)) {
    return new Response(null, { status: 400 });
  }
  try {
    return new Response(await respond(token, message), { headers: { "X-Chat": token } });
  } catch {
    return new Response("EasyBook couldn't reply. Please try again.", { status: 502 });
  }
}
