import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const enabled = process.env.DSH_RUN_SCOPE_INTEGRATION === '1'
test('installed rc5 real MCP tools scoped-context fixtures', {
  skip: enabled ? false : 'Set DSH_RUN_SCOPE_INTEGRATION=1; requires installed rc5 runtime (see script header)',
  timeout: 120000,
}, () => {
  const script = fileURLToPath(new URL('../scripts/integration-mcp-scopes.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script], {
    env: process.env, encoding: 'utf8', timeout: 110000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
  assert.match(result.stdout, /real Loader \+ MCP client register global\/A\/B/)
  assert.match(result.stdout, /all recorded MCP children exited/)
})
