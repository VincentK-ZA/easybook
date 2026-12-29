import { EmailMessage } from "cloudflare:email";
import { createMimeMessage } from "mimetext";
import PostalMime from "postal-mime";
import { z } from "zod";
import type { Env } from "./booking-agent.ts";

export const email: NonNullable<ExportedHandler<Env>["email"]> = async (
  message,
  _env,
  ctx,
) => {
  const { headers, from, to } = message;
  const auto = headers.get("auto-submitted");
  if (
    !from ||
    from.toLowerCase() === to.toLowerCase() ||
    (auto && auto.toLowerCase() !== "no") ||
    headers.has("list-id") ||
    /^(bulk|list|junk)$/i.test(headers.get("precedence") ?? "")
  )
    return;

  const id = headers.get("message-id");
  if (
    !id ||
    !/^<[^<>\s]{1,250}>$/.test(id) ||
    !z.email().safeParse(from).success ||
    !z.email().safeParse(to).success ||
    message.rawSize > 512_000
  )
    return message.setReject(
      "Send a small email with a valid Message-ID and addresses.",
    );

  const mail = await PostalMime.parse(
    await new Response(message.raw).arrayBuffer(),
  );
  const body = mail.text
    ?.split(/^(?:> |On .+ wrote:|-----Original Message-----)/im)[0]
    .trim();
  if (!body || body.length > 8000)
    return message.setReject(
      "Write a short plain-text message above any quoted replies.",
    );

  // A new subject without the private thread token starts a separate conversation.
  const token =
    z.uuid().safeParse(mail.subject?.match(/\[Easybook ([-\da-f]+)\]/i)?.[1])
      .data ?? crypto.randomUUID();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([from, to, token])),
  );
  const code = Array.from(new Uint8Array(digest).slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const agent = ctx.exports.BookingAgent.getByName("email-" + code);
  const answer = await agent.reply(body);

  const reply = createMimeMessage();
  reply.setSender({ name: "Easybook", addr: to });
  reply.setRecipient(from);
  reply.setSubject(
    `Re: [Easybook ${token}] ${(mail.subject ?? "")
      .replace(/^(re:\s*|\[Easybook [-\da-f]+\]\s*)+/i, "")
      .replace(/[\r\n]/g, " ")
      .slice(0, 100)}`,
  );
  reply.setHeader("In-Reply-To", id);
  reply.setHeader("References", id);
  reply.setHeader("Auto-Submitted", "auto-replied");
  reply.addMessage({
    contentType: "text/plain",
    data: `${answer}

--
Reply above this message and keep the subject to continue or ask for status.
Private demo code for Host review (allows approval or decline):
${code}`,
  });
  await message.reply(new EmailMessage(to, from, reply.asRaw()));
};
