import { workspaceById } from '../mcp/workspaces.js'
import { commitModels, generateCommitMessage } from './generate.js'

const SERVICE_KEY = 'branchSwitcher'
const LIMIT = 1 << 20

export function createGitHub(ctx) {
  const snapshots = new Map()
  const activeTurns = new Map()
  const pendingMerges = new Map()
  const competitor = () => {
    try { return ctx.get(SERVICE_KEY) !== undefined } catch { return true }
  }
  const directory = async (data) => {
    if (typeof data?.workspaceId === 'string') {
      const workspace = workspaceById({ ctx }, data.workspaceId)
      if (!workspace) throw Object.assign(new Error('Workspace is unavailable'), { code: 'workspace-unavailable' })
      return workspace.dir
    }
    if (typeof data?.sessionId === 'string') {
      const found = await ctx.sessionController.resolveAgent(data.sessionId)
      if ('error' in found) throw found.error
      return ctx.workingDirectory.get(found.agent.session)
    }
    throw Object.assign(new Error('A workspaceId or sessionId is required'), { code: 'invalid-target' })
  }
  const git = async (cwd, args, signal, diffExit = false) => {
    const executable = await ctx.subprocess.resolveExecutable('git', undefined, signal)
    const handle = ctx.subprocess.spawn({ argv: [executable, ...args], cwd, stdio: { stdout: { maxBytes: LIMIT }, stderr: { maxBytes: LIMIT } }, graceMs: 1000, signal })
    const outcome = await handle.done
    const stdout = handle.collected.stdout.readFrom(0).text
    const stderr = handle.collected.stderr.readFrom(0).text
    if (outcome.exitCode !== 0 && !(diffExit && outcome.exitCode === 1)) throw Object.assign(new Error((stderr || stdout || 'git command failed').trim()), { code: `git-${outcome.exitCode ?? 'failed'}` })
    return stdout
  }
  const rootOf = async (data, signal) => {
    const cwd = await directory(data)
    return (await git(cwd, ['rev-parse', '--show-toplevel'], signal)).trim()
  }
  const porcelainPaths = (output) => {
    const entries = output.split('\0')
    const paths = []
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]
      if (!entry) continue
      const status = entry.slice(0, 2)
      paths.push({ status, path: entry.slice(3) })
      if (status.includes('R') || status.includes('C')) index += 1
    }
    return paths
  }
  const readHead = async (root, signal) => {
    const [head, refs] = await Promise.all([
      git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], signal, true),
      git(root, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)%09%(HEAD)', 'refs/heads', 'refs/remotes'], signal),
    ])
    const current = head.trim() || undefined
    const unborn = !!current && !refs.split(/\r?\n/u).some((line) => line.split('\t')[0] === `refs/heads/${current}`)
    return { current, detached: current === undefined, unborn, refs }
  }
  const workingPatch = async (root, signal, unborn) => {
    if (unborn === undefined) unborn = (await readHead(root, signal)).unborn
    if (!unborn) return git(root, ['diff', '--binary', 'HEAD', '--'], signal)
    const patches = await Promise.all([
      git(root, ['diff', '--cached', '--binary', '--'], signal),
      git(root, ['diff', '--binary', '--'], signal),
    ])
    return patches.filter(Boolean).join('\n')
  }
  const state = async (data, signal) => {
    let root
    try { root = await rootOf(data, signal) } catch (error) {
      if (error.code?.startsWith('git-')) return { repository: false }
      throw error
    }
    const [head, dirty, upstream] = await Promise.all([
      readHead(root, signal),
      git(root, ['status', '--porcelain'], signal),
      git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], signal).catch(() => ''),
    ])
    const branches = []
    const remoteBranches = []
    for (const line of head.refs.split(/\r?\n/u)) {
      const [ref = '', marker = ''] = line.split('\t')
      if (ref.startsWith('refs/heads/')) branches.push({ name: ref.slice(11), current: marker.trim() === '*' })
      if (ref.startsWith('refs/remotes/')) {
        const value = ref.slice(13); const slash = value.indexOf('/')
        if (slash > 0 && value.slice(slash + 1) !== 'HEAD') remoteBranches.push({ name: value, short: value.slice(slash + 1), remote: value.slice(0, slash) })
      }
    }
    return { repository: true, toplevel: root, current: head.current, detached: head.detached, unborn: head.unborn, upstream: upstream.trim() || undefined, branches, remoteBranches, dirtyLines: dirty.split(/\r?\n/u).filter(Boolean).length }
  }
  const snapshot = async (sessionId, data, signal) => {
    const root = await rootOf({ sessionId }, signal)
    const patch = await workingPatch(root, signal)
    const row = { id: `snapshot:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, patch, at: Date.now(), messageId: data.messageId, phase: data.phase, label: data.label }
    const list = snapshots.get(sessionId) ?? []
    list.push(row)
    snapshots.set(sessionId, list.slice(-64))
    return { id: row.id, messageId: row.messageId, phase: row.phase, at: row.at }
  }
  const requireOwner = () => {
    if (competitor()) throw Object.assign(new Error('Git Branch Switcher is active; DSH Center Git is paused'), { code: 'git-owner-conflict' })
  }
  const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/u
  const ref = (value, label) => {
    const name = String(value ?? '')
    if (!name || !REF_PATTERN.test(name)) throw Object.assign(new Error(`Invalid ${label}`), { code: 'invalid-branch' })
    return name
  }
  const remote = async (root, value, signal) => {
    const name = String(value ?? '')
    const known = (await git(root, ['remote'], signal)).split(/\r?\n/u).filter(Boolean)
    if (!name || !known.includes(name)) throw Object.assign(new Error(`Remote not found: ${name}`), { code: 'remote-not-found' })
    return name
  }
  const dispatch = async (action, data = {}, options = {}) => {
    requireOwner()
    const signal = options.signal
    if (action === 'commitModels') return commitModels(ctx)
    if (action === 'generateMessage') {
      const root = await rootOf(data, signal)
      const paths = Array.isArray(data.paths) ? data.paths : []
      const status = await git(root, ['status', '--porcelain', '-z'], signal)
      const untracked = porcelainPaths(status).filter((entry) => entry.status === '??').map((entry) => entry.path)
      const tracked = paths.filter(path => !untracked.includes(path))
      const staged = await git(root, ['diff', '--cached', '--no-ext-diff', '--no-textconv', '--', '.', ...paths.map(path => `:(exclude,literal)${path}`)], signal)
      const parts = [staged]
      if (tracked.length) {
        const flags = ['--no-ext-diff', '--no-textconv']
        const selected = tracked.map(path => `:(literal)${path}`)
        if ((await readHead(root, signal)).unborn) {
          parts.push(await git(root, ['diff', '--cached', ...flags, '--', ...selected], signal))
          parts.push(await git(root, ['diff', ...flags, '--', ...selected], signal))
        } else parts.push(await git(root, ['diff', ...flags, 'HEAD', '--', ...selected], signal))
      }
      const added = paths.length ? (await git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...paths.map(path => `:(literal)${path}`)], signal)).split('\0').filter(Boolean) : []
      for (const path of added) {
        parts.push(await git(root, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--', '/dev/null', path], signal, true))
      }
      return generateCommitMessage(ctx, data, parts.filter(Boolean).join('\n'), signal)
    }
    if (action === 'state' || action === 'status') return state(data, signal)
    if (action === 'fetch') {
      const root = await rootOf(data, signal)
      const output = await git(root, ['fetch', '--all', '--prune'], signal)
      return { ...(await state(data, signal)), fetched: true, output: output.slice(-400) }
    }
    if (action === 'checkout' || action === 'create') {
      const root = await rootOf(data, signal)
      const dirty = await git(root, ['status', '--porcelain'], signal)
      if (dirty.trim() && data.confirmed !== true) return { requireConfirm: true, dirtyFiles: dirty.split(/\r?\n/u).filter(Boolean).length }
      if (action === 'checkout') {
        const name = ref(data.branch, 'branch')
        const local = await git(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'], signal)
        const refs = await git(root, ['for-each-ref', '--format=%(refname:short)', 'refs/remotes'], signal)
        const target = local.split(/\r?\n/u).includes(name) ? ['switch', '--', name] : refs.split(/\r?\n/u).includes(name) ? ['switch', '--track', '--', name] : null
        if (!target) throw Object.assign(new Error(`Branch not found: ${name}`), { code: 'branch-not-found' })
        await git(root, target, signal)
      } else {
        const name = ref(data.name, 'branch name'); const base = ref(data.base, 'base branch')
        await git(root, ['switch', '-c', name, '--', base], signal)
        await git(root, ['config', `branch.${name}.dsh-base`, base], signal)
      }
      return { ...(await state(data, signal)), switched: action === 'checkout', created: action === 'create' }
    }
    if (action === 'changes') {
      const root = await rootOf(data, signal)
      const status = await git(root, ['status', '--porcelain', '-z'], signal)
      const files = porcelainPaths(status).map((entry) => ({ path: entry.path, kind: entry.status === '??' ? 'untracked' : 'modified' }))
      return { files, root }
    }
    if (action === 'snapshot') return snapshot(data.sessionId, data, signal)
    if (action === 'diff') {
      const rows = snapshots.get(data.sessionId) ?? []
      const fromSnapshot = rows.find((item) => item.id === data.from)
      const toSnapshot = rows.find((item) => item.id === data.to)
      if (fromSnapshot || toSnapshot) {
        const current = fromSnapshot && !toSnapshot ? await workingPatch(await rootOf({ sessionId: data.sessionId }, signal), signal) : ''
        return { from: fromSnapshot?.patch ?? '', to: toSnapshot?.patch ?? current, files: [] }
      }
      const root = await rootOf(data, signal)
      const from = data.from === 'HEAD' || !data.from ? 'HEAD' : String(data.from)
      if (data.to === 'WORKTREE' && from !== 'HEAD') {
        const patch = await git(root, ['diff', from, '--'], signal)
        const names = await git(root, ['diff', '--name-only', from, '--'], signal)
        return { files: names.split(/\r?\n/u).filter(Boolean).map((path) => ({ path })), patch }
      }
      if (data.to === 'WORKTREE') {
        const selected = data.path ? [`:(literal)${String(data.path)}`] : []
        const status = await git(root, ['status', '--porcelain', '-z'], signal)
        if (data.path) {
          const entry = porcelainPaths(status).find((item) => item.path === String(data.path))
          if (entry?.status === '??') {
            const absolute = `${root}/${String(data.path).replaceAll('\\', '/')}`
            const patch = await git(root, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--', '/dev/null', absolute], signal, true)
            return { files: [{ path: String(data.path), kind: 'untracked' }], patch }
          }
          const unborn = (await readHead(root, signal)).unborn
          const patches = unborn
            ? await Promise.all([
              git(root, ['diff', '--cached', '--binary', '--', ...selected], signal),
              git(root, ['diff', '--binary', '--', ...selected], signal),
            ])
            : [await git(root, ['diff', '--binary', 'HEAD', '--', ...selected], signal)]
          return { files: [{ path: String(data.path), kind: 'modified' }], patch: patches.filter(Boolean).join('\n') }
        }
        const unborn = (await readHead(root, signal)).unborn
        const names = unborn
          ? (await Promise.all([
            git(root, ['diff', '--cached', '--name-only', '-z', '--'], signal),
            git(root, ['diff', '--name-only', '-z', '--'], signal),
          ])).join('\0')
          : await git(root, ['diff', '--name-only', '-z', 'HEAD', '--'], signal)
        const files = [...new Set(names.split('\0').filter(Boolean))].map((path) => ({ path, kind: 'modified' }))
        return { files: files.concat(status.split('\0').filter((line) => line.startsWith('??')).map((line) => ({ path: line.slice(3), kind: 'untracked' }))), patch: await workingPatch(root, signal, unborn) }
      }
      const patch = await git(root, ['diff', from, String(data.to), '--'], signal)
      const names = await git(root, ['diff', '--name-only', from, String(data.to), '--'], signal)
      return { files: names.split(/\r?\n/u).filter(Boolean).map((path) => ({ path })), patch }
    }
    if (action === 'commit') {
      const root = await rootOf(data, signal)
      const paths = Array.isArray(data.paths) ? data.paths : []
      if (paths.length) for (const path of paths) await git(root, ['add', '--', `:(literal)${path}`], signal)
      await git(root, ['commit', '-m', String(data.message ?? '').trim()], signal)
      return { committed: true }
    }
    if (action === 'push') {
      const root = await rootOf(data, signal)
      const paths = Array.isArray(data.paths) ? data.paths : []
      if (paths.length) for (const path of paths) await git(root, ['add', '--', `:(literal)${path}`], signal)
      const message = String(data.message ?? '').trim()
      if (message) await git(root, ['commit', '-m', message], signal)
      const stateNow = await state(data, signal)
      if (stateNow.upstream) await git(root, ['push'], signal)
      else {
        const name = await remote(root, data.remote ?? 'origin', signal)
        await git(root, ['push', '-u', '--', name, 'HEAD'], signal)
      }
      return { pushed: true }
    }
    if (action === 'merge' || action === 'mergeAbort') {
      const root = await rootOf(data, signal)
      if (action === 'mergeAbort') {
        await git(root, ['merge', '--abort'], signal)
        const original = pendingMerges.get(root)
        pendingMerges.delete(root)
        if (original) await git(root, ['switch', '--', original], signal)
        return { aborted: true, restoredTo: original }
      }
      const target = ref(data.target, 'target branch'); const source = ref(data.source, 'source branch')
      if (target === source) throw Object.assign(new Error('Source and target branches must differ'), { code: 'invalid-merge' })
      const local = await git(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'], signal)
      const branches = local.split(/\r?\n/u).filter(Boolean)
      if (!branches.includes(target) || !branches.includes(source)) throw Object.assign(new Error('Merge branch not found'), { code: 'branch-not-found' })
      const dirty = await git(root, ['status', '--porcelain'], signal)
      if (dirty.trim() && data.confirmed !== true) return { requireConfirm: true, dirtyFiles: dirty.split(/\r?\n/u).filter(Boolean).length }
      const original = (await git(root, ['branch', '--show-current'], signal)).trim()
      if (original !== target) await git(root, ['switch', '--', target], signal)
      try {
        const output = await git(root, ['merge', '--', source], signal)
        if (original && original !== target) await git(root, ['switch', '--', original], signal)
        return { merged: true, output: output.trim(), branch: target, restoredTo: original !== target ? original : undefined }
      } catch (error) {
        const files = (await git(root, ['diff', '--name-only', '--diff-filter=U'], signal).catch(() => '')).split(/\r?\n/u).filter(Boolean)
        if (files.length) { pendingMerges.set(root, original !== target ? original : ''); return { merged: false, conflict: true, files, branch: target, error: error.message } }
        if (original && original !== target) await git(root, ['switch', '--', original], signal).catch(() => {})
        throw error
      }
    }
    if (action === 'stashList') {
      const root = await rootOf(data, signal)
      const output = await git(root, ['stash', 'list', '--format=%gd%x09%gs'], signal)
      return { stashes: output.split(/\r?\n/u).filter(Boolean).map((line) => { const [ref, message] = line.split('\t'); return { ref, message } }) }
    }
    if (action === 'stash') {
      const root = await rootOf(data, signal)
      const paths = Array.isArray(data.paths) ? data.paths : []
      const args = ['stash', 'push', ...(data.includeUntracked ? ['--include-untracked'] : []), '-m', String(data.message ?? 'DSH Center stash')]
      if (paths.length) args.push('--', ...paths.map((path) => `:(literal)${path}`))
      await git(root, args, signal)
      return { stashed: true }
    }
    if (action === 'stashApply' || action === 'stashDrop') {
      const root = await rootOf(data, signal)
      if (action === 'stashDrop') await git(root, ['stash', 'drop', String(data.ref)], signal)
      else await git(root, data.pop ? ['stash', 'pop', String(data.ref)] : ['stash', 'apply', String(data.ref)], signal)
      return { ok: true }
    }
    if (action === 'messageSnapshots') {
      const list = snapshots.get(data.sessionId) ?? []
      const messages = new Map()
      for (const item of list) if (item.messageId) {
        const row = messages.get(item.messageId) ?? { messageId: item.messageId, title: item.label ?? item.messageId, beforeId: null, afterId: null, at: item.at }
        row[item.phase === 'before' ? 'beforeId' : 'afterId'] = item.id; messages.set(item.messageId, row)
      }
      return { messages: [...messages.values()].filter((item) => item.beforeId).sort((a, b) => a.at - b.at) }
    }
    if (action === 'diffMessage') {
      const rows = snapshots.get(data.sessionId) ?? []
      const before = rows.find((item) => item.messageId === data.messageId && item.phase === 'before')
      const after = rows.findLast((item) => item.messageId === data.messageId && item.phase === 'after')
      if (!before) throw Object.assign(new Error('Message snapshot is unavailable'), { code: 'message-not-found' })
      return dispatch('diff', { sessionId: data.sessionId, from: before.id, to: after?.id ?? 'WORKTREE' }, options)
    }
    throw Object.assign(new Error(`Unknown Git action: ${action}`), { code: 'unknown-action' })
  }
  if (!competitor()) {
    ctx.on('agent/pre-step', async (payload, next) => {
      const decision = await next()
      try {
        const ids = (decision?.kind === 'enter' && Array.isArray(decision.messages) ? decision.messages : []).map((item) => item?.id).filter((id) => typeof id === 'string' && id !== '')
        const sessionId = payload?.agent?.id
        if (sessionId && ids.length) {
          const turn = typeof payload.turn === 'number' ? payload.turn : 0
          const previous = activeTurns.get(sessionId)
          const tracked = previous?.turn === turn ? [...new Set([...previous.ids, ...ids])] : [...new Set(ids)]
          activeTurns.set(sessionId, { turn, ids: tracked })
          for (const messageId of ids) {
            const list = snapshots.get(sessionId) ?? []
            if (list.some((item) => item.messageId === messageId && item.phase === 'before')) continue
            await snapshot(sessionId, { messageId, phase: 'before', label: messageId })
          }
        }
      } catch {}
      return decision
    })
    ctx.on('agent/turn-stopping', async ({ agent }) => {
      const tracked = activeTurns.get(agent?.id)
      activeTurns.delete(agent?.id)
      for (const messageId of tracked?.ids ?? []) try { await snapshot(agent.id, { messageId, phase: 'after', label: messageId }) } catch {}
    })
  }
  return { dispatch, isActive: () => !competitor() }
}

export function competitorActive(ctx) {
  try { return ctx.get(SERVICE_KEY) !== undefined } catch { return true }
}
