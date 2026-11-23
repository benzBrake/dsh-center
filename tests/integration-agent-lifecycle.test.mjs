import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const enabled = process.env.DSH_RUN_AGENT_INTEGRATION === '1'
test('installed rc5 full Hub apply with real Agent lifecycle', {
  skip: enabled ? false : 'Set DSH_RUN_AGENT_INTEGRATION=1; requires installed rc5 runtime',
  timeout: 120000,
}, () => {
  const script = fileURLToPath(new URL('../scripts/integration-agent-lifecycle.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script], { env: process.env, encoding: 'utf8', timeout: 110000 })
  assert.ifError(result.error)
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
  assert.match(result.stdout, /full Hub apply agent\/created wiring/)
  assert.match(result.stdout, /real handle.dispose emits agent\/disposed/)
  assert.match(result.stdout, /Hub unload closes global and project MCP children before app cleanup/)
  assert.match(result.stdout, /cleanup preserves isolated user patch/)
  const jsonStart = result.stdout.lastIndexOf('\n{') + 1
  assert.ok(jsonStart > 0, 'lifecycle runner must print its final report JSON')
  const report = JSON.parse(result.stdout.slice(jsonStart))
  assert.equal(report.status, 'passed')
  assert.ok(Array.isArray(report.hubUnloadChildren) && report.hubUnloadChildren.length >= 2)
  assert.ok(report.hubUnloadChildren.every(child => child.normalExit === true && child.forcedCleanup !== true), JSON.stringify(report.hubUnloadChildren))})
