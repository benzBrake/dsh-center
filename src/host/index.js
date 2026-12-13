import { createMcp } from './mcp/index.js'
import { fail, ok } from './mcp/rpc.js'
import { registeredWorkspaces } from './mcp/workspaces.js'
import { createRules } from './rules/index.js'
import { createGitHub } from './git/index.js'
import { createSkills } from './skills/index.js'

export const name = 'dsh-center'
export const inject = ['connection', 'loader', 'subprocess', 'sessionController', 'workingDirectory', 'llm']

const MAX_REQUEST_BYTES = 2 * 1024 * 1024

async function readEnvelope(request) {
  if (Number(request.headers.get('content-length')) > MAX_REQUEST_BYTES) throw new RangeError()
  if (!request.body) return undefined
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_REQUEST_BYTES) {
        void reader.cancel().catch(() => {})
        throw new RangeError()
      }
      text += decoder.decode(value, { stream: true })
    }
    const body = JSON.parse(text + decoder.decode())
    if (body?.type === 'client-request' && typeof body.rpcId === 'string') return body
  } catch (error) {
    if (error instanceof RangeError) throw error
  } finally {
    reader.releaseLock()
  }
}

export function apply(ctx, config) {
  const mcp = createMcp(ctx, config)
  const rules = createRules(ctx)
  const git = createGitHub(ctx)
  const skills = createSkills(ctx)
  ctx.effect(() => () => rules.close(), 'dsh-hub: rules')
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => {
      const dispose = scope.connection.fetch.register({
        path: '/api/dsh-hub',
        methods: ['POST'],
        requestBody: 'streaming',
        async fetch(request) {
          const envelope = await readEnvelope(request).catch((error) => error)
          if (envelope instanceof RangeError) return new Response('request body too large', { status: 413 })
          if (!envelope || envelope instanceof Error) return new Response('invalid client-request envelope', { status: 400 })
          const { action, data } = envelope.payload ?? {}
          let result
          try {
            if (action === 'git.owner') {
              result = ok({ active: git.isActive(), owner: git.isActive() ? 'dsh-hub' : '@milestone-l/dsh-git-branch-switcher' })
            } else if (typeof action === 'string' && action.startsWith('git.')) {
              result = ok(await git.dispatch(action.slice(4), data, { signal: request.signal }))
            } else if (action === 'workspace.list') {
              const rows = registeredWorkspaces(ctx)
              result = rows ? ok({ workspaces: rows.map(({ id, dir, title }) => ({ id, path: dir, title })) })
                : fail('workspace-unavailable', 'Workspace registry unavailable')
            } else if (typeof action === 'string' && action.startsWith('mcp.')) {
              result = await mcp.dispatch(action.slice(4), data)
            } else if (typeof action === 'string' && action.startsWith('skills.')) {
              result = ok(await skills.dispatch(action.slice(7), data, { signal: request.signal }))
            } else if (typeof action === 'string' && action.startsWith('rules.')) {
              result = await rules.dispatch(action.slice(6), data, { signal: request.signal })
            } else {
              result = fail('unknown-endpoint', 'Unknown DSH Center action')
            }
          } catch (error) {
            result = fail(typeof error?.code === 'string' ? error.code : 'internal', typeof error?.message === 'string' ? error.message : 'DSH Center operation failed')
          }
          return Response.json({ type: 'server-response', rpcId: envelope.rpcId, result })
        },
      })
      return () => { void dispose() }
    }, 'dsh-hub: RPC')
  })
}
