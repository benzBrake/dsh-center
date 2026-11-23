import { workspaceById } from '../mcp/workspaces.js'
import { checkContent, RulesError, throwIfAborted } from './errors.js'
import { createFileSaves, globalRoot, readSnapshot, resolveTarget } from './files.js'

function checkExpectedRevision(revision) {
  if (typeof revision !== 'string' || revision === '') {
    throw new RulesError('invalid-input', 'A valid expectedRevision is required.')
  }
}

export function createRules(ctx) {
  const saveTarget = createFileSaves()
  const home = globalRoot()
  const lifetime = new AbortController()

  async function target({ scope, workspaceId }) {
    if (scope === 'global') return resolveTarget(home, 'global')
    if (scope !== 'project') throw new RulesError('invalid-input', 'Scope must be global or project.')
    if (typeof workspaceId !== 'string' || !workspaceId.trim()) {
      throw new RulesError('invalid-input', 'A workspace ID is required for project rules.')
    }
    const workspace = workspaceById({ ctx }, workspaceId)
    if (!workspace) throw new RulesError('workspace-unavailable', 'The selected workspace is unavailable.')
    return resolveTarget(workspace.dir, 'project')
  }

  return {
    close() { lifetime.abort() },
    async dispatch(action, data, { signal } = {}) {
      signal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal
      try {
        throwIfAborted(signal)
        if (data == null) data = {}
        if (typeof data !== 'object' || Array.isArray(data)) {
          throw new RulesError('invalid-input', 'Rules action data must be an object.')
        }
        let value
        switch (action) {
          case 'read':
            value = (await readSnapshot(await target(data))).value
            throwIfAborted(signal)
            break
          case 'save':
            checkContent(data.content)
            checkExpectedRevision(data.expectedRevision)
            value = await saveTarget(() => target(data), data.content, data.expectedRevision, signal)
            break
          default:
            throw new RulesError('unknown-action', 'Unknown rules action.')
        }
        return { ok: true, value }
      } catch (error) {
        if (!(error instanceof RulesError)) {
          return { ok: false, error: { code: 'internal', message: 'The rules operation failed.' } }
        }
        const { code, message, details } = error
        return { ok: false, error: { code, message, ...(details === undefined ? {} : { details }) } }
      }
    },
  }
}
