const form = document.querySelector("form");
const input = form.querySelector("input");
const send = form.querySelector("button");
const log = document.querySelector('[role="log"]');
const suggestions = document.querySelector("#suggestions");
let token;

document.querySelector("#new-chat").onclick = () => location.reload();

function append(text, className) {
  const bubble = document.createElement("p");
  bubble.className = className;
  bubble.textContent = text;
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
  send.disabled = true;
  const pending = append("Thinking…", "pending");
  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: token ? { "X-Chat": token } : {},
      body: message,
    });
    if (!response.ok) throw new Error();
    append(await response.text(), "reply");
    token = response.headers.get("X-Chat");
  } catch {
    append("Couldn't get a reply. Please try again.", "error");
    if (!input.value) input.value = message;
  } finally {
    pending.remove();
    send.disabled = false;
    input.focus();
  }
};
