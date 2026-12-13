/**
 * The one agent tool: rename the calling session from its own conversation.
 * The title model is the one configured in DSH Center; otherwise the session's
 * own route, otherwise the deployment default. Tool name and menu id are
 * DSH Center-specific so `dsh-ai-session-rename` can stay enabled side by side.
 */

import { readSessionInput, resolveRoute, generateTitle } from './generate.js'

export function renameTool(ctx, config) {
  return {
    name: 'session_rename_hub',
    description:
      'Rename the current session from its own conversation: reads your messages, asks the DSH Center title model (configured in DSH Center settings; otherwise the session model, otherwise the default model) for a short title, and applies it. The new title is pinned as an explicit rename, so automatic titling stops for this session.',
    parameters: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: 'Session id to rename. Omit to rename the calling session; any other id is rejected.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          sessionId: { type: 'string' },
          title: { type: 'string' },
        },
        required: ['sessionId', 'title'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: `Renamed the session to "${value.title}".` }]
      },
    },
    async execute(args, exec) {
      const session = exec.agent?.session
      if (session === undefined) {
        throw new Error('session_rename_hub needs a calling session')
      }
      const requested = typeof args?.sessionId === 'string' ? args.sessionId.trim() : ''
      if (requested.length > 0 && requested !== session.id) {
        throw new Error(`only the calling session can be renamed; refusing "${requested}"`)
      }
      const input = readSessionInput(ctx, session)
      const route = resolveRoute(config, input)
      if (route === undefined) {
        throw new Error('no model route is configured, recorded for this session, or set as default; pick a title model in DSH Center settings')
      }
      const generated = await generateTitle(ctx, input, route, exec.signal)
      const titles = ctx.get('sessionTitle')
      if (titles === undefined) {
        throw new Error('this deployment mounts no session-title service')
      }
      const accepted = titles.rename(session, generated.title)
      return { sessionId: session.id, title: accepted.title }
    },
  }
}
