/**
 * Title-generation prompt, bounds, and the helpers that shape one title.
 *
 * Shared by the agent tool (`session_rename_hub`) and the sidebar menu
 * request, so both entry points produce the same kind of title.
 */

/** Bounds keep the prompt cheap and the call predictable. */
export const MAX_MESSAGES = 40
export const MAX_MESSAGE_CHARS = 2000
export const MAX_INPUT_BYTES = 24000
export const MAX_OUTPUT_TOKENS = 96
export const TIMEOUT_MS = 45000
export const MAX_TITLE_CHARS = 24

export const SYSTEM_PROMPT = [
  'You name a chat session from what it was about.',
  'Return only the title on one line, in plain text, in the language the user writes in.',
  'No quotes, no prefix, no explanation, no Markdown, no code, no emoji, no trailing punctuation.',
  'For Chinese, Japanese, or Korean aim for about 8 to 14 characters; otherwise aim for 3 to 6 words.',
  'Describe the concrete topic or task, never the act of chatting.',
].join('\n')

/** Text blocks of one message, as plain text. */
export function textOf(message) {
  const blocks = Array.isArray(message?.content) ? message.content : []
  return blocks
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
    .trim()
}

/**
 * Human prompts only: `source.kind === 'user'` keeps real typed messages and
 * leaves injected context, goal continuation rounds, and tool traffic aside.
 */
export function userPrompts(messages) {
  const prompts = []
  for (const message of messages) {
    if (message?.role !== 'user') continue
    if (message.source?.kind !== 'user') continue
    const text = textOf(message)
    if (text.length === 0) continue
    prompts.push(text.length > MAX_MESSAGE_CHARS ? text.slice(0, MAX_MESSAGE_CHARS) : text)
  }
  return prompts.slice(-MAX_MESSAGES)
}

/** Trim markdown/quote decoration models sometimes wrap a one-line answer in. */
export function stripDecorations(input) {
  let text = String(input ?? '').trim()
  const LEADING = /^[#>*_\-`"'“”‘’「」『』【】[\]()（）。，．,.;；:：!！?？\s]+/u
  const TRAILING = /[#>*_\-`"'“”‘»』】[\]()（）。，．,.;；:：!！?？\s]+$/u
  for (let round = 0; round < 3; round += 1) {
    const before = text
    text = text.replace(LEADING, '').replace(TRAILING, '').trim()
    if (text === before) break
  }
  return text
}

/** First non-empty line, de-decorated, clamped to a readable length. */
export function titleFromOutput(raw) {
  const line = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(part => part.trim())
    .find(part => part.length > 0)
  if (line === undefined) return undefined
  const title = stripDecorations(line)
  if (title.length === 0) return undefined
  const characters = [...title]
  return characters.length > MAX_TITLE_CHARS ? characters.slice(0, MAX_TITLE_CHARS).join('') : title
}
