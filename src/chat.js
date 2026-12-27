const form = document.querySelector("form");
const input = form.querySelector("input");
const send = form.querySelector("button");
const log = document.querySelector('[role="log"]');
const suggestions = document.querySelector("#suggestions");
const list = document.querySelector("select");
const key = "easybook";
let session = JSON.parse(sessionStorage.getItem(key) || "{}");
function save() {
  sessionStorage.setItem(key, JSON.stringify(session));
}
function headers() {
  return {
    ...(session.token && { "X-Session": session.token }),
    ...(session.chat && { "X-Chat": session.chat }),
  };
}
function lock() {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(key + session.token, { ifAvailable: true }, (held) => {
        resolve(Boolean(held));
        if (held) return new Promise(() => {});
      })
      .catch(reject);
  });
}
function reset() {
  sessionStorage.removeItem(key);
  location.reload();
}
function selectChat(chat) {
  session.chat = chat;
  save();
  location.reload();
}
document.querySelector("#reset").onclick = reset;
document.querySelector("#new-chat").onclick = () => selectChat(null);
list.onchange = () => selectChat(list.value || null);

function append(text, className) {
  const bubble = document.createElement("p");
  bubble.className = className;
  bubble.textContent = text;
  const path = text.match(/Awaiting approval · (\/review\/[a-f0-9-]{36})/);
  if (className === "reply" && path) {
    const link = document.createElement("a");
    link.href = path[1];
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Review in demo back office";
    bubble.textContent = text.replace(path[1], "");
    bubble.append(document.createElement("br"), link);
  }
  log.append(bubble);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

for (const button of suggestions.querySelectorAll("button")) {
  button.onclick = () => {
    input.value = button.textContent;
    form.requestSubmit();
  };
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || send.disabled) return;
  suggestions.remove();
  append(message, "guest");
  input.value = "";
  send.disabled = list.disabled = true;
  const pending = append("Thinking…", "pending");
  try {
    const response = await fetch("/chat", { method: "POST", headers: headers(), body: message });
    if (response.status === 403) return reset();
    if (response.headers.has("X-Session")) {
      session.token = response.headers.get("X-Session");
      if (!(await lock())) return reset();
    }
    if (!session.chat && response.headers.has("X-Chat")) {
      session.chat = response.headers.get("X-Chat");
      list.add(new Option(message.slice(0, 40), session.chat, false, true));
      save();
    }
    if (!response.ok) throw new Error();
    append(await response.text(), "reply");
  } catch {
    append("Couldn't get a reply. Please try again.", "error");
    if (!input.value) input.value = message;
  } finally {
    pending.remove();
    send.disabled = list.disabled = false;
    input.focus();
  }
};

if (session.token) {
  send.disabled = list.disabled = true;
  try {
    if (!(await lock())) reset();
    else {
      const response = await fetch("/chat", { headers: headers() });
      if (response.status === 403) reset();
      else {
        const { chats, messages } = await response.json();
        for (const { chat, title } of chats)
          list.add(new Option(title, chat, false, chat === session.chat));
        if (messages.length) suggestions.remove();
        for (const m of messages) append(m.content, m.role === "user" ? "guest" : "reply");
      }
    }
  } catch {
    append("Couldn't restore this chat. Refresh to retry.", "error");
  } finally {
    send.disabled = list.disabled = false;
  }
}
