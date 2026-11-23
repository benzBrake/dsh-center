import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../src/client/rules.js', import.meta.url), 'utf8')
// Evaluate only the production state functions. No React, DOM, or browser mock.
const state = vm.runInNewContext(`${source}\n({ createRulesDraftStore, reconcileRulesRead, rulesErrorCode, rulesErrorSummaryKey })`, { AbortController })
const target = (workspaceId) => ({ scope: 'project', workspaceId })
const snapshot = { content: 'disk rules', revision: 'disk-revision', path: 'project/AGENTS.md', exists: true }

test('rules drafts are isolated by registered target IDs and survive view teardown', () => {
  const store = state.createRulesDraftStore()
  const a = target('id:a'), b = target('id:b'), global = { scope: 'global' }
  store.update(a, { content: 'draft A' })
  store.update(b, { content: 'draft B' })
  store.update(global, { content: 'global draft' })
  const job = store.begin(a)
  store.update(a, { busy: 'read' })
  store.cancel(a, job)
  assert.equal(store.get(a).content, 'draft A')
  assert.equal(store.get(b).content, 'draft B')
  assert.equal(store.get(global).content, 'global draft')
  assert.equal(store.hasDrafts(), true)
  assert.equal(store.get(a), store.get(a), 'useSyncExternalStore snapshot must be stable')
})

test('new requests abort old requests only for the same target and fence late results', async () => {
  const store = state.createRulesDraftStore()
  const a = target('A'), b = target('B')
  const old = store.begin(a), other = store.begin(b)
  const latest = store.begin(a)
  store.update(a, { busy: 'save', content: 'current draft' })
  await Promise.resolve()
  assert.equal(old.signal.aborted, true)
  assert.equal(other.signal.aborted, false)
  assert.equal(store.current(a, old), false)
  assert.equal(store.current(a, latest), true)
  assert.equal(store.current(b, other), true)
  assert.equal(store.finish(a, old), false)
  assert.equal(store.get(a).busy, 'save')
  assert.equal(store.cancel(a, old), false, 'unmount of the old editor must not cancel the new editor')
  assert.equal(latest.signal.aborted, false)
  assert.equal(store.finish(a, latest), true)
  assert.equal(store.get(a).busy, null)
})


test('cancel restores only the selected draft to its loaded baseline', () => {
  const store = state.createRulesDraftStore()
  const a = target('A'), b = target('B')
  store.update(a, { content: 'original draft', base: 'old disk', revision: 'base-revision', error: { code: 'revision-conflict' } })
  store.update(b, { content: 'other draft' })
  const entry = store.discard(a, 'discarded')
  assert.equal(entry.content, 'old disk')
  assert.equal(entry.revision, 'base-revision')
  assert.equal(entry.error, null)
  assert.equal(entry.notice, 'discarded')
  assert.equal(store.dirty(entry), false)
  assert.equal(store.get(b).content, 'other draft')
})

test('explicit load uses the latest file as the new edit baseline', () => {
  const patch = state.reconcileRulesRead({ content: 'old draft', base: 'old disk' }, snapshot, true)
  assert.equal(patch.content, snapshot.content)
  assert.equal(patch.base, snapshot.content)
  assert.equal(patch.revision, snapshot.revision)
  assert.equal(patch.loaded, true)
  assert.equal(patch.retained, false)
})

test('unload protection covers in-progress saves and text edits', () => {
  const store = state.createRulesDraftStore()
  const a = target('A')
  store.update(a, { busy: 'save' })
  assert.equal(store.hasDrafts(), true)
  store.update(a, { busy: null, content: 'draft' })
  assert.equal(store.hasDrafts(), true)
  store.discard(a)
  assert.equal(store.hasDrafts(), false)
})

test('subscriptions dispose and notify every view of an updated target', () => {
  const store = state.createRulesDraftStore()
  let notified = 0
  const dispose = store.subscribe(() => notified++)
  store.update(target('A'), { content: 'draft' })
  assert.equal(notified, 1)
  dispose()
  store.update(target('A'), { content: 'next draft' })
  assert.equal(notified, 1)
})

test('rule error codes map to actionable localized summary keys while retaining diagnostics', () => {
  for (const [code, expected] of [
    ['revision-conflict', 'errConflict'], ['workspace-unavailable', 'errWorkspace'], ['content-too-large', 'errLarge'],
    ['timeout', 'errTimeout'], ['aborted', 'errAbort'], ['backup-failed', 'errBackup'],
  ]) {
    const error = { code, message: code + ': raw detail' }
    assert.equal(state.rulesErrorCode(error), code)
    assert.equal(state.rulesErrorSummaryKey(error), expected)
  }
  assert.equal(state.rulesErrorCode({ message: 'write-failed: raw detail' }), 'write-failed')
  assert.equal(state.rulesErrorSummaryKey({ code: 'unexpected', message: 'raw detail' }), 'error')
})

test('factory insertion compiles in memory without generating or modifying build artifacts', async () => {
  const mcp = await readFile(new URL('../src/client/mcp.js', import.meta.url), 'utf8')
  const marker = '\t\tmodule.exports = { apply: apply, inject: inject };'
  assert.ok(mcp.includes(marker))
  new Function(mcp.replace(marker, source + '\n' + marker))
})
