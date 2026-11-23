import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const enabled = process.env.DSH_RUN_AGENT_TURN_INTEGRATION === '1'
test('installed rc5 real AgentLoop requests contain current scoped MCP tools', {
  skip: enabled ? false : 'Set DSH_RUN_AGENT_TURN_INTEGRATION=1; requires installed rc5 runtime',
  timeout: 120000,
}, () => {
  const script = fileURLToPath(new URL('../scripts/integration-agent-turn.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script], { env: process.env, encoding: 'utf8', timeout: 110000 })
  assert.ifError(result.error)
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
  assert.match(result.stdout, /actual adapter stream requests from real A\/B turns/)
  assert.match(result.stdout, /next real A model request observes watched config replacement/)
  const start = result.stdout.lastIndexOf('\n{\n')
  assert.notEqual(start, -1, 'The runner must print its final JSON evidence')
  const report = JSON.parse(result.stdout.slice(start + 1))
  assert.equal(report.status, 'passed')
  assert.equal(report.requests.length, 3)
  const [aFirst, bFirst, aNext] = report.requests
  assert.equal(aFirst.sessionId, aNext.sessionId)
  assert.notEqual(aFirst.sessionId, bFirst.sessionId)
  assert.match(aFirst.userText, /A first turn/)
  assert.match(bFirst.userText, /B first turn/)
  assert.match(aNext.userText, /A next turn after external config edit/)
  assert.deepEqual(aFirst.tools, ['mcp__turna__echo', 'mcp__turnglobal__echo'])
  assert.deepEqual(bFirst.tools, ['mcp__turnb__echo', 'mcp__turnglobal__echo'])
  assert.deepEqual(aNext.tools, ['mcp__turna2__echo', 'mcp__turnglobal__echo'])
  assert.ok(!aNext.tools.includes('mcp__turna__echo'))
  assert.ok(Array.isArray(report.hubUnloadChildren) && report.hubUnloadChildren.length >= 2)
  assert.ok(report.hubUnloadChildren.every(child => child.normalExit === true))
  assert.ok(report.children.every(child => child.normalExit === true && child.forcedCleanup === false))
  assert.deepEqual(report.cleanupErrors, [])
})
