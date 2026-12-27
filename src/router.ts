import { failure, type Debug } from "./debug.ts";
import type { Owner } from "./provider.ts";

export async function routeChat(
  request: Request,
  db: D1Database,
  respond: (owner: Owner, message?: string) => Promise<unknown>,
  debug?: Debug,
) {
  if (new URL(request.url).pathname !== "/chat") return new Response(null, { status: 404 });
  const send = request.method === "POST";
  if (!send && request.method !== "GET") return new Response(null, { status: 405 });
  const message = (await request.text()).trim();
  if (send && (!message || message.length > 2000)) return new Response(null, { status: 400 });

  const business = "demo";
  const session = request.headers.get("X-Session");
  const chat = request.headers.get("X-Chat");
  const denied = () => new Response(null, { status: 403 });
  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    let guest: string;
    if (session !== null) {
      const found = await db
        .prepare("SELECT guest FROM guests WHERE business=? AND session=?")
        .bind(business, session)
        .first<{ guest: string }>();
      if (!found) return denied();
      guest = found.guest;
    } else {
      if (!send || chat !== null) return denied();
      guest = crypto.randomUUID();
      const credential = crypto.randomUUID();
      await db.prepare("INSERT INTO guests VALUES (?,?,?)").bind(business, guest, credential).run();
      headers.set("X-Session", credential);
    }
    if (chat !== null) {
      const owned = await db
        .prepare("SELECT 1 FROM chats WHERE business=? AND guest=? AND chat=?")
        .bind(business, guest, chat)
        .first();
      if (!owned) return denied();
    }
    if (!send) {
      const list = await db
        .prepare("SELECT chat,title FROM chats WHERE business=? AND guest=? ORDER BY rowid DESC")
        .bind(business, guest)
        .all();
      const messages = chat ? await respond({ business, guest, chat }) : [];
      return Response.json({ chats: list.results, messages }, { headers });
    }
    const id = chat ?? crypto.randomUUID();
    if (!chat)
      await db
        .prepare("INSERT INTO chats VALUES (?,?,?,?)")
        .bind(business, guest, id, message.slice(0, 40))
        .run();
    headers.set("X-Chat", id);
    return new Response(String(await respond({ business, guest, chat: id }, message)), { headers });
  } catch (error) {
    debug?.("chat.error", { chat, ...failure(error) });
    return new Response("EasyBook couldn't reply. Please try again.", { status: 502, headers });
  }
}
