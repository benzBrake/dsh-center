import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { probeServer } from '../src/host/mcp/probe.js'

const fixture = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url))
const config = (args = []) => ({ transport: 'stdio', command: process.execPath, args: [fixture, ...args] })
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (error) { if (error.code === 'ESRCH') return false; throw error } }
async function exited(pid) {
  const deadline = Date.now() + 5000
  while (alive(pid) && Date.now() < deadline) await delay(20)
  assert.equal(alive(pid), false, 'MCP child process was left running')
}

test('Hub probe performs a real stdio handshake/tools list and closes its subprocess', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hub-probe-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const pidFile = join(dir, 'pid')
  const result = await probeServer(config(['normal', pidFile]), 5000)
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.toolCount, 1)
  await exited(Number(await readFile(pidFile, 'utf8')))
})

test('actual MCP fixture supports tool calls over the same stdio transport', async () => {
  const client = new Client({ name: 'hub-test', version: '1.0.0' }, { capabilities: {} })
  try {
    const options = config()
    await client.connect(new StdioClientTransport({ command: options.command, args: options.args }))
    assert.equal((await client.listTools()).tools[0].name, 'echo')
    const result = await client.callTool({ name: 'echo', arguments: { text: 'project-A' } })
    assert.deepEqual(result.content, [{ type: 'text', text: 'project-A' }])
  } finally { await client.close() }
})

test('Hub probe times out a nonresponsive real server and closes its subprocess', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hub-probe-timeout-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const pidFile = join(dir, 'pid')
  const result = await probeServer(config(['stall', pidFile]), 1000)
  assert.equal(result.ok, false)
  assert.match(result.error, /1000ms/)
  await exited(Number(await readFile(pidFile, 'utf8')))
})
