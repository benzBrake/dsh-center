/**
 * 旧配置检测：profile 的 cordis.patch.yml 顶层还会出现 mcp-client 行
 * （旧式全局 MCP 写法）。DSH Center 仅提示迁移。
 */

import { existsSync, readFileSync } from 'node:fs'

import { MCP_CLIENT } from './constants.js'
import { yamlSchema } from './yaml.js'

export async function readPatchRows(file) {
  const { yaml, schema } = await yamlSchema()
  if (!existsSync(file)) return { rows: [], header: '', exists: false }
  const text = readFileSync(file, 'utf8')
  const header = splitHeader(text)
  if (text.trim() === '') return { rows: [], header, exists: true }
  const parsed = yaml.load(text, { schema })
  if (parsed === null || parsed === undefined) return { rows: [], header, exists: true }
  if (!Array.isArray(parsed)) throw new Error(`${file} 顶层必须是数组`)
  return { rows: parsed, header, exists: true }
}

/** 文件开头的注释块：补丁被整份重写时要把说明保留下来。 */
export function splitHeader(text) {
  const out = []
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*-\s/.test(line)) break
    out.push(line)
  }
  return out.join('\n').replace(/\s*$/, '')
}

/** 把补丁文件里所有顶层 mcp-client 行摊平（含 insert 包裹）。 */
export function collectPatchMcpRows(rows) {
  const found = []
  const visit = (container, owner) => {
    for (let index = container.length - 1; index >= 0; index--) {
      const row = container[index]
      if (row?.name === MCP_CLIENT) found.push({ container, owner, index, row })
    }
  }
  visit(rows, undefined)
  for (const row of rows) {
    if (Array.isArray(row?.insert)) visit(row.insert, row)
  }
  return found
}

