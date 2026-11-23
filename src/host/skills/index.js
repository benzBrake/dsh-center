import { access, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { dump, load } from 'js-yaml'
import { homeDir } from '../mcp/paths.js'
import { workspaceById } from '../mcp/workspaces.js'
import { catalog, downloadSkill, preview, repository } from './catalog.js'

const validName = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
const problem = (code, message) => Object.assign(new Error(message), { code })

function parse(content) {
  const match = /^(---\r?\n)([\s\S]*?)^---\r?$(?:\n|$)/m.exec(content)
  if (!match || match.index !== 0) throw problem('invalid-skill', 'Add YAML frontmatter with name and description.')
  const data = load(match[2])
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw problem('invalid-skill', 'Skill frontmatter must be a YAML mapping.')
  if (!validName(data.name)) throw problem('invalid-skill', 'Use lowercase letters, digits and single hyphens for the skill name.')
  if (typeof data.description !== 'string' || !data.description.trim()) throw problem('invalid-skill', 'A skill description is required.')
  const boolean = (key, fallback) => {
    const value = data[key]
    if (value === undefined) return fallback
    if (typeof value === 'boolean') return value
    if (typeof value === 'string' && /^(true|yes|on|1|false|no|off|0)$/i.test(value.trim())) return /^(true|yes|on|1)$/i.test(value.trim())
    if (value === 1 || value === 0) return value === 1
    throw problem('invalid-skill', 'Use a boolean for ' + key + '.')
  }
  for (const key of ['disableModelInvocation', 'modelInvocable', 'userInvocable']) {
    if (Object.hasOwn(data, key)) throw problem('invalid-skill', 'Use disable-model-invocation and user-invocable for invocation settings.')
  }
  const modelInvocable = !boolean('disable-model-invocation', false)
  const userInvocable = boolean('user-invocable', true)
  return { data, body: content.slice(match[0].length), modelInvocable, userInvocable }
}

async function projectRoot(cwd) {
  let current = resolve(cwd)
  while (true) {
    try { await access(join(current, '.git')); return current } catch (error) { if (error.code !== 'ENOENT') throw error }
    const parent = dirname(current)
    if (parent === current) return resolve(cwd)
    current = parent
  }
}

export function createSkills(ctx) {
  const settingsFile = join(homeDir(), 'hub-skills.json')
  const selected = process.env.DSH_AGENTS_HOME?.trim() || join(homedir(), '.agents')
  const agentsHome = selected === '~' ? homedir() : /^~[/\\]/.test(selected) ? join(homedir(), selected.slice(2)) : resolve(selected)

  async function settings() {
    try { return JSON.parse(await readFile(settingsFile, 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return { directory: 'agents' }; throw error }
  }

  async function rootsFor(data) {
    if (data.scope === 'global') return { agents: join(agentsHome, 'skills'), dsh: join(homeDir(), 'skills') }
    if (data.scope !== 'project') throw problem('invalid-input', 'Select global or project scope.')
    const workspace = workspaceById({ ctx }, data.workspaceId)
    if (!workspace) throw problem('workspace-unavailable', 'Select an available workspace.')
    const project = await projectRoot(workspace.dir)
    return { agents: join(project, '.agents', 'skills'), dsh: join(project, '.dsh', 'skills') }
  }

  const identify = (skill, source) => ({ ...skill, id: source + ':' + skill.id, source })

  function locate(root, id) {
    if (typeof id !== 'string' || !id || id === '.system' || id.startsWith('.') || /[\\/]/.test(id)) {
      throw problem('invalid-input', 'Select a skill from the list.')
    }
    const path = resolve(root, id)
    if (!path.startsWith(resolve(root) + sep)) throw problem('invalid-input', 'Select a skill from the list.')
    return path
  }

  async function entryAt(root, id) {
    const entry = locate(root, id)
    const info = await stat(entry)
    const bundle = info.isDirectory()
    if (!bundle && (!info.isFile() || !id.endsWith('.md'))) throw problem('invalid-input', 'Select a Markdown skill or a skill directory.')
    return { entry, path: bundle ? join(entry, 'SKILL.md') : entry, bundle }
  }

  async function read(root, id) {
    const { path } = await entryAt(root, id)
    const content = await readFile(path, 'utf8')
    try {
      const parsed = parse(content)
      return { id, path, content, name: parsed.data.name, description: parsed.data.description,
        modelInvocable: parsed.modelInvocable, userInvocable: parsed.userInvocable,
        enabled: parsed.modelInvocable || parsed.userInvocable, valid: true }
    } catch (error) {
      return { id, path, content, name: id.replace(/\.md$/, ''), description: '', enabled: false, valid: false, diagnostic: error.message }
    }
  }

  async function list(root) {
    let entries
    try { entries = await readdir(root, { withFileTypes: true }) } catch (error) { if (error.code === 'ENOENT') return { root, skills: [] }; throw error }
    const skills = []
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (!entry.isDirectory() && !entry.isSymbolicLink() && !(entry.isFile() && entry.name.endsWith('.md'))) continue
      try {
        const { content, ...summary } = await read(root, entry.name)
        skills.push(summary)
      } catch (error) {
        if (!['ENOENT', 'invalid-input'].includes(error.code)) throw error
      }
    }
    skills.sort((a, b) => a.name.localeCompare(b.name))
    return { root, skills }
  }

  return {
    async dispatch(action, data = {}, { signal } = {}) {
      if (action === 'catalog') return catalog(data, signal)
      if (action === 'repository') return repository(data, signal)
      if (action === 'preview') return preview(data.locator, signal)
      if (action === 'settings') {
        if (data.directory !== 'agents' && data.directory !== 'dsh') throw problem('invalid-input', 'Select .agents or .dsh for skill installation.')
        await mkdir(dirname(settingsFile), { recursive: true })
        await writeFile(settingsFile, JSON.stringify({ directory: data.directory }, null, 2) + '\n', 'utf8')
        return { directory: data.directory }
      }
      const roots = await rootsFor(data)
      const { directory = 'agents' } = await settings()
      if (action === 'list') {
        const lists = await Promise.all(Object.entries(roots).map(async ([source, root]) => {
          const value = await list(root)
          return value.skills.map((skill) => identify(skill, source))
        }))
        return { root: roots[directory], roots, directory, skills: lists.flat().sort((a, b) => a.name.localeCompare(b.name)) }
      }
      const targeted = ['read', 'save', 'toggle', 'remove'].includes(action)
      const source = targeted ? String(data.id).split(':')[0] : directory
      if (!Object.hasOwn(roots, source)) throw problem('invalid-input', 'Select a skill from the list.')
      const id = targeted ? String(data.id).slice(source.length + 1) : undefined
      const root = roots[source]
      const readSelected = async (entryId) => identify(await read(root, entryId), source)
      switch (action) {
        case 'install': {
          const bundle = await downloadSkill(data.locator, signal)
          const parsed = parse(bundle.content)
          const name = parsed.data.name
          const current = await list(root)
          if (current.skills.some((skill) => skill.name === name || skill.id === name || skill.id === name + '.md')) throw problem('skill-exists', 'A skill with this name already exists.')
          signal?.throwIfAborted()
          await mkdir(root, { recursive: true })
          const directory = locate(root, name)
          try { await mkdir(directory) } catch (error) { if (error.code === 'EEXIST') throw problem('skill-exists', 'A skill directory with this name already exists.'); throw error }
          for (const resource of bundle.resources) {
            const path = join(directory, resource.path)
            await mkdir(dirname(path), { recursive: true })
            await writeFile(path, resource.content, { flag: 'wx' })
          }
          return readSelected(name)
        }
        case 'read': return readSelected(id)
        case 'create': {
          if (!validName(data.name)) throw problem('invalid-input', 'Use lowercase letters, digits and single hyphens for the skill name.')
          if (typeof data.description !== 'string' || !data.description.trim()) throw problem('invalid-input', 'A skill description is required.')
          if (typeof data.body !== 'string') throw problem('invalid-input', 'Enter the skill instructions.')
          const content = '---\n' + dump({ name: data.name, description: data.description.trim() }, { lineWidth: -1, noRefs: true }) + '---\n\n' + data.body
          const current = await list(root)
          if (current.skills.some((skill) => skill.name === data.name || skill.id === data.name || skill.id === data.name + '.md')) throw problem('skill-exists', 'A skill with this name already exists.')
          await mkdir(root, { recursive: true })
          const directory = locate(root, data.name)
          try { await mkdir(directory) } catch (error) { if (error.code === 'EEXIST') throw problem('skill-exists', 'A skill directory with this name already exists.'); throw error }
          await writeFile(join(directory, 'SKILL.md'), content, 'utf8')
          return readSelected(data.name)
        }
        case 'save': {
          if (typeof data.content !== 'string') throw problem('invalid-input', 'Enter the skill Markdown content.')
          parse(data.content)
          const { path } = await entryAt(root, id)
          await writeFile(path, data.content, 'utf8')
          return readSelected(id)
        }
        case 'toggle': {
          if (typeof data.enabled !== 'boolean') throw problem('invalid-input', 'Choose the skill invocation state.')
          const value = await readSelected(id)
          const parsed = parse(value.content)
          parsed.data['disable-model-invocation'] = !data.enabled
          parsed.data['user-invocable'] = data.enabled
          const content = '---\n' + dump(parsed.data, { lineWidth: -1, noRefs: true }) + '---\n' + parsed.body
          await writeFile(value.path, content, 'utf8')
          return readSelected(id)
        }
        case 'remove': {
          const { entry, bundle } = await entryAt(root, id)
          await rm(entry, { recursive: bundle })
          return { id: data.id }
        }
        default: throw problem('unknown-action', 'Unknown skills action.')
      }
    },
  }
}
