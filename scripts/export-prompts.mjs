import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const home = process.env.CODEX_HOME || join(homedir(), '.codex')
const output = join(root, '.prompts')

async function readTitles() {
  const index = await readFile(join(home, 'session_index.jsonl'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  const titles = new Map()
  // Codex appends a new entry when a conversation is renamed.
  for (const line of index.split('\n')) {
    if (!line.trim()) continue
    try {
      const { id, thread_name } = JSON.parse(line)
      if (typeof thread_name === 'string' && thread_name.trim()) titles.set(id, thread_name)
    } catch {
      console.warn('Skipping malformed Codex session index entry')
    }
  }
  return titles
}

function inProject(cwd) {
  if (!cwd || !isAbsolute(cwd)) return false
  const path = relative(root, cwd)
  return !isAbsolute(path) && path.split(sep)[0] !== '..'
}

function userText(message) {
  const text = message.content
    .filter(part => part.type === 'input_text')
    .map(part => part.text).join('\n')
  if (/^\s*<(environment_context|turn_aborted|permissions instructions|subagent_notification)>/i.test(text)
      || text.startsWith('# AGENTS.md instructions for ')) return ''
  const reply = text.match(/^<send_user_message_question_reply>\s*([\s\S]+?)\s*<\/send_user_message_question_reply>$/)
  if (!reply) return text
  return JSON.parse(reply[1]).map(({ question, answer }) => [question, answer].join('\n\n')).join('\n\n')
}

async function exportSession(file) {
  const input = createReadStream(file)
  const lines = createInterface({ input, crlfDelay: Infinity })
  const entries = []
  let messages = 0
  let calls = 0
  function flushCalls() {
    if (calls) entries.push(`*${calls} tool call${calls === 1 ? '' : 's'}*`)
    calls = 0
  }
  let id
  try {
    for await (const line of lines) {
      if (!line.trim()) continue
      const { type, payload, timestamp } = JSON.parse(line)
      if (!id) {
        // Stop at the header for unrelated sessions.
        if (type !== 'session_meta' || !inProject(payload.cwd)) return 0
        if (payload.source?.subagent?.other === 'guardian') return 0
        id = payload.id ?? payload.session_id
        if (!id || !/^[\w-]+$/.test(id)) throw Error('Invalid session ID')
        continue
      }
      if (type !== 'response_item') continue
      if (payload.type.endsWith('_call')) {
        calls++
        continue
      }
      if (payload.type !== 'message') continue
      let text
      if (payload.role === 'user') {
        text = userText(payload)
      } else if (payload.role === 'assistant' &&
          [undefined, null, 'commentary', 'final_answer'].includes(payload.phase)) {
        text = payload.content.filter(part => part.type === 'output_text')
          .map(part => part.text).join('\n')
      } else continue
      if (!text.trim()) continue
      flushCalls()
      const role = payload.role === 'user' ? 'User' : 'Assistant'
      // Keep embedded Markdown and HTML literal in the transcript.
      const body = text.split('\n').map(line => line.trim() ? '    ' + line.trimEnd() : '').join('\n')
      entries.push(`## ${role} · ${timestamp}\n\n${body.trimEnd()}`)
      messages++
    }
    flushCalls()
  } finally {
    input.destroy()
  }
  if (messages) {
    await mkdir(output, { recursive: true })
    const title = titles.get(id)
    const frontmatter = title ? `---\ntitle: ${JSON.stringify(title)}\n---\n\n` : ''
    await writeFile(join(output, id + '.md'), frontmatter + '# EasyBook conversation\n\n' + entries.join('\n\n') + '\n')
  }
  return messages
}

async function writeIndex() {
  const chats = []
  for (const file of await readdir(output)) {
    if (!/^[\w-]+\.md$/.test(file)) continue
    const transcript = await readFile(join(output, file), 'utf8')
    const title = transcript.match(/^---\ntitle: (.+)\n---/u)?.[1]
    const name = title ? JSON.parse(title) : 'Untitled chat'
    const first = transcript.match(/^## (?:User|Assistant) · (.+)$/m)?.[1]
    if (!first || !Number.isFinite(Date.parse(first))) throw Error('Missing timestamp in ' + file)
    const start = new Date(first).toISOString()
    const label = name.replace(/\s+/g, ' ').replace(/[\\[\]|`*_<>]/g, '\\$&')
    chats.push({ start, file, label })
  }
  chats.sort((a, b) => a.start.localeCompare(b.start) || a.file.localeCompare(b.file))
  const reset = '01a2bd5b-3edb-7641-9c84-04181a80dca8.md'
  const note = chats.some(chat => chat.file === reset)
    ? '\n\\* **Change of approach.** The current app grew from this minimal ThinkHarness demo. Earlier chats document the first prototype.\n'
    : ''
  const rows = chats.map(({ start, file, label }) =>
    `| ${start.slice(0, 16).replace('T', ' ')} | [${label}](.prompts/${file})${file === reset ? ' \\*' : ''} |`)
  await writeFile(join(root, 'PROMPTS.md'),
    '# Prompts\n\n| Started (UTC) | Chat |\n| --- | --- |\n' + rows.join('\n') + '\n' + note)
}

const titles = await readTitles()
let count = 0
for (const directory of ['sessions', 'archived_sessions']) {
  const folder = join(home, directory)
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue
    try {
      count += await exportSession(join(entry.parentPath, entry.name))
    } catch (error) {
      console.error('Failed to export', entry.name, error.code ?? error.name)
      process.exitCode = 1
    }
  }
}
console.log('Exported %d messages to .prompts/.', count)
if (!count) process.exitCode = 1
if (!process.exitCode) await writeIndex()
