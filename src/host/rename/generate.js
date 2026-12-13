/**
 * Route resolution and one title generation.
 *
 * Route priority: an explicit override (the picker's choice), then the title
 * model configured in DSH Center, then the session's own last route, then the
 * deployment default. Reading the log and generating the title are separate
 * steps so the Session is only touched inside the synchronous inspect window.
 */

import {
  MAX_INPUT_BYTES,
  MAX_OUTPUT_TOKENS,
  SYSTEM_PROMPT,
  TIMEOUT_MS,
  titleFromOutput,
  userPrompts,
} from './prompt.js'

/** A failure the browser can classify by `code`. */
export class RenameError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RenameError'
    this.code = code
  }
}

/** The title model configured in DSH Center; `undefined` while it follows the session. */
export function configuredRoute(config) {
  const provider = config.provider.get()
  const model = config.model.get()
  if (!provider || !model) return undefined
  const reasoningEffort = config.reasoningEffort.get()
  return reasoningEffort ? { provider, model, reasoningEffort } : { provider, model }
}

/** The route this session itself last used; the deployment default is the fallback. */
export function sessionRoute(ctx, session) {
  const config = session.requestHeader()?.config
  if (config?.provider && config.model) {
    return { provider: config.provider, model: config.model }
  }
  const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
  if (selection?.provider && selection.model) {
    return { provider: selection.provider, model: selection.model }
  }
  return undefined
}

/**
 * Read what generation needs from one live or prepared Session.
 * Synchronous on purpose: `sessionQuery.inspectSession` only lends the Session
 * inside its getter's call.
 * @returns `{ sessionId, prompts, sessionRoute }`
 */
export function readSessionInput(ctx, session) {
  return {
    sessionId: session.id,
    prompts: userPrompts(session.deriveMessages()),
    sessionRoute: sessionRoute(ctx, session),
  }
}

/** @returns `{ provider, model, reasoningEffort? } | undefined` */
export function resolveRoute(config, input, override) {
  if (override) return override
  return configuredRoute(config) ?? input.sessionRoute
}

/** Reasoning models get their cheapest effort; a configured effort wins. */
const lowestEffort = (controls, model) => {
  const effort = model.reasoning?.efforts?.[0]?.id
  return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
}

function generationFailure(error, signal) {
  if (signal.aborted) return new RenameError('aborted', 'title generation was cancelled')
  const message = error instanceof Error ? error.message : String(error)
  return new RenameError('generation-failed', message)
}

/**
 * Generate one title from an already-read session input on an explicit route.
 * @returns `{ sessionId, title, provider, model }`
 */
export async function generateTitle(ctx, input, route, signal) {
  if (input.prompts.length === 0) {
    throw new RenameError('no-messages', 'this session has no user messages to name it from yet')
  }
  const framed = [
    'Generate the session title from this JSON array of human messages:',
    JSON.stringify(input.prompts, undefined, 2),
  ].join('\n')
  const inputBytes = Buffer.byteLength(framed, 'utf8')
  if (inputBytes > MAX_INPUT_BYTES) {
    throw new RenameError('input-too-large', `conversation excerpt is ${inputBytes} bytes, exceeding the ${MAX_INPUT_BYTES} byte limit`)
  }
  const deadline = AbortSignal.timeout(TIMEOUT_MS)
  const combined = signal === undefined ? deadline : AbortSignal.any([signal, deadline])
  const controls = { provider: route.provider, model: route.model, maxTokens: MAX_OUTPUT_TOKENS, temperature: 0.2 }
  const configuredEffort = typeof route.reasoningEffort === 'string' && route.reasoningEffort !== ''
  let call
  try {
    call = configuredEffort
      ? await ctx.llm.prepareCall({ ...controls, reasoningEffort: route.reasoningEffort }, combined)
      : await ctx.llm.prepareCall(controls, combined, lowestEffort)
  } catch (error) {
    throw generationFailure(error, combined)
  }
  const options = {
    ...call.config,
    messages: [{ role: 'user', content: [{ type: 'text', text: framed }] }],
    system: SYSTEM_PROMPT,
    sessionId: input.sessionId,
    signal: combined,
  }
  let text = ''
  let finish
  try {
    for await (const chunk of call.stream(options)) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') finish = chunk.reason
    }
  } catch (error) {
    throw generationFailure(error, combined)
  }
  const kind = finish?.kind
  if (kind === 'aborted') throw new RenameError('aborted', 'title generation was cancelled')
  if (kind === 'error') throw new RenameError('generation-failed', finish?.failure?.message ?? 'title generation failed')
  if (kind === 'max-tokens') throw new RenameError('generation-failed', 'title generation hit the output token limit')
  if (kind === 'tool-calls') throw new RenameError('generation-failed', 'title generation must return text only')
  const title = titleFromOutput(text)
  if (title === undefined) throw new RenameError('generation-failed', 'the model returned an empty title')
  return { sessionId: input.sessionId, title, provider: call.config.provider, model: call.config.model }
}
