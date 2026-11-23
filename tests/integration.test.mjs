import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

// Explicit opt-in keeps the ordinary unit suite independent of a Desktop install.
// This runs the same script used for manual rc.5 verification, in a new process.
test('installed DSH 0.2.2-rc.5 isolated profile integration', {
  skip: process.env.DSH_RUN_INTEGRATION !== '1' ? 'Set DSH_RUN_INTEGRATION=1 and the documented runtime/package-manager variables' : false,
  timeout: 180_000,
}, () => {
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/integration-rc5.mjs', import.meta.url))], {
    env: process.env, encoding: 'utf8', timeout: 170_000, maxBuffer: 4 * 1024 * 1024,
  })
  assert.ifError(child.error)
  assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`)
  assert.match(child.stdout, /PASS real rc\.5 boot\/Loader activates Hub Host/)
  assert.match(child.stdout, /PASS disable disposes Hub RPC and removes Client graph registration/)
})
