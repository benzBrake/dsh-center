import { mkdir, readFile, writeFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const [mcp, rules, gitPanel, git, skills] = await Promise.all([read('../src/client/mcp.js'), read('../src/client/rules.js'), read('../src/client/git-panel.js'), read('../src/client/git.js'), read('../src/client/skills.js')])
const start = 'window.__ModuleLoader__.load({'
const end = '\t\tmodule.exports = { apply: apply, inject: inject };'
if (!mcp.includes(start) || !mcp.includes(end)) throw new Error('MCP ModuleLoader factory did not match build markers')

const { name } = JSON.parse(await read('../package.json'))
const hub = mcp.replace('id: "dsh-mcp-management",', `id: ${JSON.stringify(name)},`).replace(end, `
${rules}

${gitPanel}

${git}

${skills}

    async function callHub(ctx, action, data, options) {
      const result = await ctx.connection.rpc.call('/api', 'dsh-hub', { action, data }, options);
      if (result?.ok) return result.value;
      throw RpcError(result?.error ?? { code: 'internal', message: 'Empty DSH Center response' });
    }
    module.exports = {
      inject,
      apply(ctx) {
        apply(ctx);
        mountRules(ctx, h, React, callHub);
        mountGit(ctx, h, React, callHub);
        mountSkills(ctx, h, React, callHub);
      },
    };`)
new Function(hub)
await mkdir(new URL('../dist/', import.meta.url), { recursive: true })
await writeFile(new URL('../dist/client.js', import.meta.url), hub)
