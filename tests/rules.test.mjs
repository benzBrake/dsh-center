import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createRules } from '../src/host/rules/index.js'
import { createFileSaves, readSnapshot } from '../src/host/rules/files.js'

async function setup(t, extra = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-hub-rules-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const one = join(root, 'project-a')
  const two = join(root, 'project-b')
  await Promise.all([mkdir(one), mkdir(two)])
  const workspaces = new Map([['one', { path: one }], ['two', { path: two }]])
  const inheritedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  let rules
  try {
    rules = createRules({ get: (key) => key === 'workspaceRegistry' ? workspaces : extra[key] })
  } finally {
    if (inheritedHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = inheritedHome
  }
  return { dispatch: rules.dispatch, home, one, two, workspaces }
}

const global = { scope: 'global' }
const project = (workspaceId = 'one') => ({ scope: 'project', workspaceId })

function unwrap(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error))
  return result.value
}

function expectError(result, code) {
  assert.equal(result.ok, false, JSON.stringify(result.value))
  assert.equal(result.error.code, code)
  return result.error.details
}

test('global rules create the DSH home and keep each previous version in a unique backup', async (t) => {
  const { dispatch, home } = await setup(t)
  const missing = unwrap(await dispatch('read', global))
  assert.deepEqual(missing, { path: join(home, 'AGENTS.md'), exists: false, content: '', revision: missing.revision })
  const content = '\ufeff# 原规则\r\n- 保留换行\r\n'
  const first = unwrap(await dispatch('save', { ...global, content, expectedRevision: missing.revision }))
  assert.equal(first.backupPath, null)
  assert.notEqual(first.revision, missing.revision)
  const second = unwrap(await dispatch('save', { ...global, content: 'second', expectedRevision: first.revision }))
  const third = unwrap(await dispatch('save', { ...global, content: '', expectedRevision: second.revision }))
  assert.equal(await readFile(second.backupPath, 'utf8'), content)
  assert.equal(await readFile(third.backupPath, 'utf8'), 'second')
  assert.notEqual(second.backupPath, third.backupPath)
  assert.equal((await readdir(home)).length, 3)
  assert.deepEqual(unwrap(await dispatch('read', global)), { path: first.path, exists: true, content: '', revision: third.revision })
})

test('project rules use workspace IDs and bind the revision to the resolved path', async (t) => {
  const { dispatch, one, two, workspaces } = await setup(t)
  const input = project()
  expectError(await dispatch('read', { ...input, workspaceId: undefined, dir: one }), 'invalid-input')
  expectError(await dispatch('read', project(one)), 'workspace-unavailable')
  const oneState = unwrap(await dispatch('read', { ...input, dir: two }))
  const twoState = unwrap(await dispatch('read', project('two')))
  assert.equal(oneState.path, join(one, 'AGENTS.md'))
  assert.notEqual(oneState.revision, twoState.revision)
  expectError(await dispatch('save', { ...project('two'), content: 'project one', expectedRevision: oneState.revision }), 'revision-conflict')
  workspaces.delete('one')
  expectError(await dispatch('save', { ...input, content: 'removed', expectedRevision: oneState.revision }), 'workspace-unavailable')
  assert.deepEqual(await readdir(one), [])
  assert.deepEqual(await readdir(two), [])
})

test('concurrent saves serialize, and stale writes preserve external edits', async (t) => {
  const { dispatch, one } = await setup(t)
  const input = project()
  const snapshot = unwrap(await dispatch('read', input))
  const save = (content) => dispatch('save', { ...input, content, expectedRevision: snapshot.revision })
  const results = await Promise.all([save('first'), save('second')])
  const saved = unwrap(results.find((result) => result.ok))
  expectError(results.find((result) => !result.ok), 'revision-conflict')
  assert.equal(await readFile(snapshot.path, 'utf8'), saved.content)
  await writeFile(snapshot.path, 'external')
  const conflict = expectError(await dispatch('save', { ...input, content: 'stale', expectedRevision: saved.revision }), 'revision-conflict')
  assert.equal(conflict.revision, unwrap(await dispatch('read', input)).revision)
  assert.equal(await readFile(snapshot.path, 'utf8'), 'external')
  assert.deepEqual(await readdir(one), ['AGENTS.md'])
})

test('directory, symlink, malformed file, oversized input, and missing version are rejected', async (t) => {
  const { dispatch, one, two } = await setup(t)
  const input = project()
  const snapshot = unwrap(await dispatch('read', input))
  expectError(await dispatch('save', { ...input, content: 'draft' }), 'invalid-input')
  expectError(await dispatch('save', { ...input, content: '\ud800', expectedRevision: snapshot.revision }), 'invalid-input')
  expectError(await dispatch('save', { ...input, content: '中'.repeat(100_000), expectedRevision: snapshot.revision }), 'content-too-large')
  const bad = join(two, 'AGENTS.md')
  await writeFile(bad, Buffer.from([0xfe, 0xff]))
  expectError(await dispatch('read', project('two')), 'target-unavailable')
  await writeFile(bad, 'x'.repeat(256 * 1024 + 1))
  expectError(await dispatch('read', project('two')), 'content-too-large')
  try {
    await symlink(bad, snapshot.path, 'file')
  } catch (error) {
    if (process.platform !== 'win32' || !['EACCES', 'EPERM'].includes(error.code)) throw error
    await mkdir(snapshot.path)
  }
  expectError(await dispatch('read', input), 'target-unavailable')
  expectError(await dispatch('save', { ...input, content: 'draft', expectedRevision: snapshot.revision }), 'target-unavailable')
  assert.equal((await readFile(bad)).length, 256 * 1024 + 1)
  assert.deepEqual(await readdir(one), ['AGENTS.md'])
})

test('project save writes the draft verbatim and never accesses global rules or models', async (t) => {
  const { dispatch, one } = await setup(t, new Proxy({}, { get: () => { throw new Error('Unexpected service access') } }))
  const globalSnapshot = unwrap(await dispatch('read', global))
  const globalText = '# Global'
  unwrap(await dispatch('save', { ...global, content: globalText, expectedRevision: globalSnapshot.revision }))
  const original = unwrap(await dispatch('read', project()))
  assert.deepEqual(await readdir(one), [])
  const content = '  # Project draft\r\n'
  const saved = unwrap(await dispatch('save', { ...project(), content, expectedRevision: original.revision }))
  assert.equal(saved.backupPath, null)
  assert.equal(await readFile(saved.path, 'utf8'), content)
  assert.equal(await readFile(globalSnapshot.path, 'utf8'), globalText)
  expectError(await dispatch('compose'), 'unknown-action')
  expectError(await dispatch('models'), 'unknown-action')
})

test('an aborted save preserves the original and a closed service rejects reads', async (t) => {
  const { dispatch, one } = await setup(t)
  const original = unwrap(await dispatch('read', project()))
  const saved = unwrap(await dispatch('save', { ...project(), content: '# Existing', expectedRevision: original.revision }))
  expectError(await dispatch('save', { ...project(), content: 'draft', expectedRevision: saved.revision }, { signal: AbortSignal.abort() }), 'aborted')
  assert.equal(await readFile(saved.path, 'utf8'), '# Existing')
  assert.deepEqual(await readdir(one), ['AGENTS.md'])
  const rules = createRules({ get: () => ({ get: () => ({ path: one }) }) })
  rules.close()
  expectError(await rules.dispatch('read', project()), 'aborted')
})

test('rules share the workspace list resolver with MCP when only list is exposed', async (t) => {
  const { one } = await setup(t)
  const rules = createRules({ get: (key) => key === 'workspaceRegistry' ? { list: () => [{ id: 'one', path: one }] } : undefined })
  assert.equal(unwrap(await rules.dispatch('read', project())).path, join(one, 'AGENTS.md'))
})

test('retargeting before queue acquisition is rejected even with the new target revision', async (t) => {
  const { one, two } = await setup(t)
  const a = { path: join(one, 'AGENTS.md'), scope: 'project' }
  const b = { path: join(two, 'AGENTS.md'), scope: 'project' }
  const expected = (await readSnapshot(b)).value.revision
  let calls = 0
  await assert.rejects(createFileSaves()(() => Promise.resolve(++calls === 1 ? a : b), 'draft', expected), (error) => {
    assert.equal(error.code, 'revision-conflict')
    assert.equal(error.details.currentPath, b.path)
    return true
  })
  assert.deepEqual(await readdir(one), [])
  assert.deepEqual(await readdir(two), [])
})

test('retargeting before rename preserves both originals and the backup recovery path', async (t) => {
  const { one, two } = await setup(t)
  const a = { path: join(one, 'AGENTS.md'), scope: 'project' }
  const b = { path: join(two, 'AGENTS.md'), scope: 'project' }
  await writeFile(a.path, 'original A')
  await writeFile(b.path, 'original B')
  const expected = (await readSnapshot(a)).value.revision
  let calls = 0
  let details
  await assert.rejects(createFileSaves()(() => Promise.resolve(++calls < 3 ? a : b), 'draft', expected), (error) => {
    assert.equal(error.code, 'revision-conflict')
    assert.equal(error.details.currentPath, b.path)
    details = error.details
    return true
  })
  assert.equal(await readFile(a.path, 'utf8'), 'original A')
  assert.equal(await readFile(b.path, 'utf8'), 'original B')
  assert.equal(await readFile(details.backupPath, 'utf8'), 'original A')
  assert.equal((await readdir(one)).some((name) => name.endsWith('.tmp')), false)
})
