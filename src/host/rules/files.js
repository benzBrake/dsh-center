import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath, rename, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { MAX_TEXT_BYTES, RulesError, throwIfAborted } from './errors.js'

const FILE_NAME = 'AGENTS.md'
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

// Match resolveDshHome() in the installed DSH. A nonblank override is used verbatim.
export function globalRoot() {
  let selected = process.env.DSH_HOME
  if (!selected?.trim()) selected = join(homedir(), '.dsh')
  if (selected === '~') return homedir()
  if (/^~[/\\]/.test(selected)) selected = join(homedir(), selected.slice(2))
  return resolve(selected)
}

async function canonicalDirectory(path, allowMissing) {
  try {
    const actual = await realpath(path)
    if (!(await stat(actual)).isDirectory()) throw new Error('Not a directory')
    return actual
  } catch (error) {
    const parent = dirname(path)
    if (allowMissing && error?.code === 'ENOENT' && parent !== path) {
      // Detect a dangling symlink instead of treating it as a creatable directory.
      await lstat(path).then(
        () => { throw new Error('Unresolved directory entry') },
        (failure) => { if (failure?.code !== 'ENOENT') throw failure },
      )
      return join(await canonicalDirectory(parent, true), basename(path))
    }
    throw error
  }
}

export async function resolveTarget(root, scope) {
  try {
    if (typeof root !== 'string' || !isAbsolute(root)) throw new Error('Invalid root')
    const directory = await canonicalDirectory(root, scope === 'global')
    return { path: join(directory, FILE_NAME), scope }
  } catch {
    if (scope === 'project') throw new RulesError('workspace-unavailable', 'The workspace directory is unavailable.')
    throw new RulesError('target-unavailable', 'The DSH home directory is unavailable.')
  }
}

function fileKey(path) {
  return process.platform === 'win32' ? path.toLowerCase() : path
}

function checkTargetPath(expected, actual) {
  if (fileKey(expected) !== fileKey(actual)) {
    throw new RulesError('revision-conflict', 'The rules target changed. Reload it before saving.', { path: expected, currentPath: actual })
  }
}

function revisionOf(path, bytes) {
  const hash = createHash('sha256').update(fileKey(path)).update(bytes === undefined ? '\0missing\0' : '\0file\0')
  if (bytes !== undefined) hash.update(bytes)
  return hash.digest('hex')
}

export async function readSnapshot({ path }) {
  let handle
  try {
    const entry = await lstat(path)
    if (!entry.isFile()) throw new RulesError('target-unavailable', 'AGENTS.md must be a regular file.', { path })
    handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const info = await handle.stat()
    if (!info.isFile() || info.dev !== entry.dev || info.ino !== entry.ino) {
      throw new RulesError('target-unavailable', 'AGENTS.md changed while it was opening.', { path })
    }
    if (info.size > MAX_TEXT_BYTES) throw new RulesError('content-too-large', 'AGENTS.md exceeds 256 KiB.', { path })
    const buffer = Buffer.allocUnsafe(MAX_TEXT_BYTES + 1)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    if (offset > MAX_TEXT_BYTES) throw new RulesError('content-too-large', 'AGENTS.md exceeds 256 KiB.', { path })
    const bytes = buffer.subarray(0, offset)
    let content
    try {
      content = decoder.decode(bytes)
    } catch {
      throw new RulesError('target-unavailable', 'AGENTS.md is not a valid UTF-8 file.', { path })
    }
    return { value: { path, exists: true, content, revision: revisionOf(path, bytes) }, bytes, mode: info.mode & 0o777 }
  } catch (error) {
    if (error?.code === 'ENOENT') return { value: { path, exists: false, content: '', revision: revisionOf(path) } }
    if (error instanceof RulesError) throw error
    throw new RulesError('target-unavailable', 'The rules file could not be read.', { path })
  } finally {
    await handle?.close()
  }
}

export function checkRevision(snapshot, expected) {
  if (expected !== undefined && snapshot.value.revision !== expected) {
    const { path, revision } = snapshot.value
    throw new RulesError('revision-conflict', 'The rules file changed. Reload it before saving.', { path, revision })
  }
}

async function writeExclusive(path, bytes, mode, preserveMode = false) {
  const handle = await open(path, 'wx', mode)
  try {
    try {
      await handle.writeFile(bytes)
      if (preserveMode && process.platform !== 'win32') await handle.chmod(mode)
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch (error) {
    await rm(path, { force: true }).catch(() => {})
    throw error
  }
}

export function createFileSaves() {
  const queues = new Map()

  return async function saveTarget(resolveCurrentTarget, content, expectedRevision, signal) {
    const original = await resolveCurrentTarget()
    const key = fileKey(original.path)
    const previous = queues.get(key)
    const pending = (async () => {
      await previous?.catch(() => {})
      const currentTarget = await resolveCurrentTarget()
      checkTargetPath(original.path, currentTarget.path)
      const current = await readSnapshot(currentTarget)
      checkRevision(current, expectedRevision)
      throwIfAborted(signal)
      return commit(currentTarget, current, Buffer.from(content), resolveCurrentTarget, signal)
    })()
    queues.set(key, pending)
    try {
      return await pending
    } finally {
      if (queues.get(key) === pending) queues.delete(key)
    }
  }
}

async function commit(target, snapshot, bytes, resolveCurrentTarget, signal) {
  const { path, scope } = target
  const suffix = `${Date.now()}-${randomUUID()}`
  const temp = join(dirname(path), `.${FILE_NAME}.${suffix}.tmp`)
  let createdTemp = false
  let backupPath = null
  let stage = 'write-failed'
  try {
    if (scope === 'global') await mkdir(dirname(path), { recursive: true })
    await writeExclusive(temp, bytes, snapshot.mode ?? (scope === 'global' ? 0o600 : 0o644), snapshot.mode !== undefined)
    createdTemp = true
    if (snapshot.bytes !== undefined) {
      stage = 'backup-failed'
      const candidate = `${path}.bak-${suffix}`
      await writeExclusive(candidate, snapshot.bytes, 0o600)
      backupPath = candidate
    }
    stage = 'write-failed'
    const latestTarget = await resolveCurrentTarget()
    checkTargetPath(path, latestTarget.path)
    const latest = await readSnapshot(latestTarget)
    checkRevision(latest, snapshot.value.revision)
    throwIfAborted(signal)
    await rename(temp, path)
    createdTemp = false
    return { path, exists: true, content: bytes.toString('utf8'), revision: revisionOf(path, bytes), backupPath }
  } catch (error) {
    if (error instanceof RulesError) {
      if (backupPath !== null) error.details = { ...error.details, path, backupPath }
      throw error
    }
    const message = stage === 'backup-failed' ? 'The previous rules could not be backed up.' : 'The rules file could not be saved.'
    throw new RulesError(stage, message, { path, backupPath })
  } finally {
    if (createdTemp) await rm(temp, { force: true }).catch(() => {})
  }
}
