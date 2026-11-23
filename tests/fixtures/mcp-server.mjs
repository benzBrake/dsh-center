import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { writeFileSync } from 'node:fs'

if (process.argv[3]) writeFileSync(process.argv[3], String(process.pid))
if (process.argv[2] === 'stall') {
  process.stdin.resume()
} else {
  const server = new Server({ name: 'hub-fixture', version: '1.0.0' }, { capabilities: { tools: {} } })
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [{ name: 'echo', description: 'Fixture echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] }))
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => ({ content: [{ type: 'text', text: String(params.arguments?.text ?? '') }] }))
  await server.connect(new StdioServerTransport())
}
