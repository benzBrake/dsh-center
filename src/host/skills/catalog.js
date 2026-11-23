import { load } from 'js-yaml'
import { unzipSync } from 'fflate'

const problem = (code, message) => Object.assign(new Error(message), { code })
const encodePath = (value) => value.split('/').map(encodeURIComponent).join('/')

function resourcePath(value) {
  if (typeof value !== 'string' || !value || /[\\:\0]/.test(value)
    || value.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw problem('invalid-resource-path', 'The skill contains an invalid resource path.')
  }
  return value
}

function metadata(content, fallback) {
  const match = /^---\r?\n([\s\S]*?)^---\r?$(?:\n|$)/m.exec(content)
  let data
  try { data = match?.index === 0 ? load(match[1]) : null } catch { data = null }
  return {
    name: typeof data?.name === 'string' ? data.name : fallback,
    description: typeof data?.description === 'string' ? data.description : '',
  }
}

async function request(url, signal) {
  let response
  const timeout = AbortSignal.timeout(30_000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    response = await fetch(url, { signal: requestSignal, headers: { Accept: 'application/json', 'User-Agent': 'dsh-hub' } })
  } catch (error) {
    if (signal?.aborted) throw error
    throw problem('catalog-unavailable', 'The skill source could not be reached. Try again.')
  }
  if (!response.ok) {
    const source = new URL(url).hostname
    throw problem('catalog-unavailable', `${source} returned HTTP ${response.status}. Try again or choose another skill source.`)
  }
  return response
}

function githubLocator(repository) {
  if (typeof repository !== 'string') throw problem('invalid-input', 'Enter a public GitHub repository URL or owner/repository.')
  let value = repository.trim()
  let ref
  let path = ''
  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value)
    if (url.hostname !== 'github.com' || url.protocol !== 'https:') throw problem('invalid-input', 'Enter a public HTTPS GitHub repository URL.')
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    value = parts.slice(0, 2).join('/')
    if (parts[2] === 'tree' || parts[2] === 'blob') {
      ref = parts[3]
      path = parts.slice(4).join('/').replace(/(?:^|\/)SKILL\.md$/, '')
    }
  }
  value = value.replace(/\.git$/, '').replace(/\/$/, '')
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(value)) throw problem('invalid-input', 'Enter a public GitHub repository URL or owner/repository.')
  return { provider: 'github', repository: value, ...(ref ? { ref } : {}), ...(path ? { path: resourcePath(path) } : {}) }
}

async function githubTree(input, signal) {
  const locator = { ...githubLocator(input.repository), ...input, provider: 'github' }
  const repository = githubLocator(locator.repository).repository
  const base = `https://api.github.com/repos/${repository}`
  const ref = locator.ref || (await (await request(base, signal)).json()).default_branch
  if (typeof ref !== 'string' || !ref) throw problem('repository-unavailable', 'The repository has no default branch.')
  const result = await (await request(`${base}/git/trees/${encodeURIComponent(ref)}?recursive=1`, signal)).json()
  if (result.truncated) throw problem('repository-too-large', 'The repository file listing is incomplete. Choose a smaller skill repository.')
  const paths = (result.tree ?? []).filter((entry) => entry.type === 'blob').map((entry) => resourcePath(entry.path))
  return { locator: { provider: 'github', repository, ref, path: locator.path ? resourcePath(locator.path) : '' }, paths }
}

async function githubFile(locator, path, signal) {
  const url = `https://raw.githubusercontent.com/${locator.repository}/${encodeURIComponent(locator.ref)}/${encodePath(path)}`
  return new Uint8Array(await (await request(url, signal)).arrayBuffer())
}

async function githubSkills(tree, signal) {
  const prefix = tree.locator.path ? tree.locator.path + '/' : ''
  const paths = tree.paths.filter((path) => path.startsWith(prefix) && (path === 'SKILL.md' || path.endsWith('/SKILL.md')))
  const skills = []
  for (let i = 0; i < paths.length; i += 6) {
    const rows = await Promise.all(paths.slice(i, i + 6).map(async (path) => {
      const directory = path === 'SKILL.md' ? '' : path.slice(0, -'/SKILL.md'.length)
      const content = new TextDecoder().decode(await githubFile(tree.locator, path, signal))
      return {
        id: `${tree.locator.repository}/${directory || 'SKILL.md'}`,
        ...metadata(content, directory.split('/').at(-1) || tree.locator.repository.split('/')[1]),
        source: tree.locator.repository,
        locator: { ...tree.locator, path: directory },
      }
    }))
    skills.push(...rows)
  }
  return skills
}

function clawReference(value) {
  if (typeof value !== 'string' || !/^@?[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)?$/.test(value)) {
    throw problem('invalid-input', 'Select a ClawHub skill from the catalog.')
  }
  const parts = value.replace(/^@/, '').split('/')
  return parts.length === 2 ? { owner: parts[0], slug: parts[1] } : { slug: parts[0] }
}

function clawUrl(locator, endpoint, params = {}) {
  const { owner, slug } = clawReference(locator.slug)
  const url = new URL('https://clawhub.ai/api/v1/' + (endpoint === 'download' ? 'download' : `skills/${encodeURIComponent(slug)}${endpoint}`))
  if (endpoint === 'download') url.searchParams.set('slug', slug)
  if (owner) url.searchParams.set('owner', owner)
  if (locator.version) url.searchParams.set('version', locator.version)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url
}

async function clawBundle(input, signal) {
  const info = await (await request(clawUrl(input, ''), signal)).json()
  const version = input.version || info.latestVersion?.version
  const owner = info.owner?.handle
  const { slug } = clawReference(input.slug)
  const locator = { provider: 'clawhub', slug: owner ? `@${owner}/${slug}` : input.slug, ...(version ? { version } : {}) }
  const bytes = new Uint8Array(await (await request(clawUrl(locator, 'download'), signal)).arrayBuffer())
  let archive
  try { archive = unzipSync(bytes) } catch { throw problem('invalid-skill-archive', 'The skill download could not be opened as a ZIP archive.') }
  const resources = Object.entries(archive).filter(([path]) => !path.endsWith('/')).map(([path, content]) => ({ path: resourcePath(path), content }))
  const skill = resources.find((entry) => entry.path === 'SKILL.md')
  if (!skill) throw problem('invalid-skill', 'The downloaded skill is missing SKILL.md.')
  const content = new TextDecoder().decode(skill.content)
  return { ...metadata(content, slug), content, files: resources.map((entry) => entry.path), locator, resources }
}

async function githubBundle(input, signal, download) {
  const tree = await githubTree(input, signal)
  let locator = tree.locator
  if (input.path === undefined && input.skillId) {
    const matchingPath = tree.paths.find((path) => path === `${input.skillId}/SKILL.md` || path.endsWith(`/${input.skillId}/SKILL.md`))
    if (matchingPath) locator = { ...locator, path: matchingPath.slice(0, -'/SKILL.md'.length) }
    else {
      const skills = await githubSkills(tree, signal)
      const skill = skills.find((entry) => entry.name === input.skillId)
      if (!skill) throw problem('skill-unavailable', 'The selected skill was not found in this repository.')
      locator = skill.locator
    }
  }
  const prefix = locator.path ? locator.path + '/' : ''
  const paths = tree.paths.filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length))
  if (!paths.includes('SKILL.md')) throw problem('invalid-skill', 'Select a repository directory containing SKILL.md.')
  const skill = await githubFile(locator, prefix + 'SKILL.md', signal)
  const content = new TextDecoder().decode(skill)
  const resources = [{ path: 'SKILL.md', content: skill }]
  if (download) {
    const remaining = paths.filter((path) => path !== 'SKILL.md')
    for (let i = 0; i < remaining.length; i += 6) {
      resources.push(...await Promise.all(remaining.slice(i, i + 6).map(async (path) => ({ path, content: await githubFile(locator, prefix + path, signal) }))))
    }
  }
  return { ...metadata(content, locator.path.split('/').at(-1) || locator.repository.split('/')[1]), content, files: paths, locator, resources }
}

export async function catalog(data, signal) {
  const query = typeof data.query === 'string' ? data.query.trim() : ''
  if (data.provider === 'skills-sh') {
    if (!query) return { skills: [] }
    const url = new URL('https://skills.sh/api/search')
    url.searchParams.set('q', query)
    url.searchParams.set('limit', '20')
    const result = await (await request(url, signal)).json()
    return { skills: (result.skills ?? []).filter((item) => /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(item.source)).map((item) => ({
      id: item.id || `${item.source}/${item.skillId}`, name: item.name || item.skillId,
      description: item.description || '', source: item.source, downloads: item.installs,
      locator: { provider: 'github', repository: item.source, skillId: item.skillId },
    })) }
  }
  if (data.provider !== 'clawhub') throw problem('invalid-input', 'Choose ClawHub or skills.sh.')
  const url = new URL(query ? 'https://clawhub.ai/api/v1/search' : 'https://clawhub.ai/api/v1/skills')
  url.searchParams.set('limit', '10')
  if (query) url.searchParams.set('q', query)
  else url.searchParams.set('sort', 'downloads')
  if (data.cursor) url.searchParams.set('cursor', data.cursor)
  const result = await (await request(url, signal)).json()
  return {
    skills: (result.items ?? result.results ?? []).map((item) => {
      const slug = item.ownerHandle ? `@${item.ownerHandle}/${item.slug}` : item.slug
      return {
        id: slug, name: item.displayName || item.slug, description: item.summary || item.description || '',
        source: 'ClawHub', downloads: item.stats?.downloads ?? item.downloads,
        locator: { provider: 'clawhub', slug, ...(item.latestVersion?.version ? { version: item.latestVersion.version } : {}) },
      }
    }),
    ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
  }
}

export async function repository(data, signal) {
  return { skills: await githubSkills(await githubTree(githubLocator(data.repository), signal), signal) }
}

export async function downloadSkill(locator, signal, download = true) {
  if (locator?.provider === 'github') return githubBundle(locator, signal, download)
  if (locator?.provider === 'clawhub') return clawBundle(locator, signal)
  throw problem('invalid-input', 'Select a skill from a catalog or GitHub repository.')
}

export async function preview(locator, signal) {
  const { resources, ...value } = await downloadSkill(locator, signal, false)
  return value
}
