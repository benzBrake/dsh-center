/**
 * Session rename (AI) — Host half of the DSH Center module.
 *
 * Browser actions under the DSH Center RPC (`rename.` prefix):
 *  - config.read / config.save : the title model configured in DSH Center
 *  - models / modelInfo         : the shared model catalog and reasoning efforts
 *  - generate                   : a title generated from the session's own log
 *
 * The title model lives in the DSH Center plugin Config as volatile fields, so
 * changing it updates in place and the rest of DSH Center keeps running.
 */

import { RenameError, configuredRoute, generateTitle, readSessionInput, resolveRoute } from './generate.js'

/** Normalize `{ provider, model, reasoningEffort? }`; both ids are required. */
function checkRoute(route) {
  const provider = typeof route?.provider === 'string' ? route.provider.trim() : ''
  const model = typeof route?.model === 'string' ? route.model.trim() : ''
  if (provider === '' || model === '') {
    throw new RenameError('invalid-input', 'A title model needs both provider and model.')
  }
  const reasoningEffort = typeof route.reasoningEffort === 'string' && route.reasoningEffort !== '' ? route.reasoningEffort : undefined
  return reasoningEffort === undefined ? { provider, model } : { provider, model, reasoningEffort }
}

/** `false` while the draft follows the session; an empty pair clears the config. */
function nextConfig(data) {
  const provider = typeof data?.provider === 'string' ? data.provider.trim() : ''
  const model = typeof data?.model === 'string' ? data.model.trim() : ''
  if (provider === '' && model === '') return {}
  return checkRoute(data)
}

export function createRename(ctx, config) {
  const lifetime = new AbortController()

  async function readConfig() {
    return configuredRoute(config) ?? {}
  }

  async function saveConfig(data) {
    const next = nextConfig(data)
    const entry = ctx.fiber.entry
    const editor = ctx.get('configEditor')
    if (entry === undefined || editor === undefined) {
      throw new RenameError('config-unavailable', 'Configuration cannot be saved in this profile')
    }
    await editor.edit(entry, () => next)
    return configuredRoute(config) ?? {}
  }

  async function catalog() {
    const providers = ctx.llm.listProviders()
    const lists = await Promise.all(providers.map(provider => ctx.llm.listModels(provider.id)))
    return {
      providers: providers.map((provider, index) => ({
        id: provider.id,
        name: provider.name,
        models: lists[index].map(({ id, name, description }) => ({ id, name, ...(description === undefined ? {} : { description }) })),
      })),
    }
  }

  async function modelInfo(route, signal) {
    const info = await ctx.llm.resolveModelInfo(route.provider, route.model, signal)
    const efforts = info.reasoning?.efforts ?? []
    return {
      provider: route.provider,
      model: route.model,
      efforts: efforts.map(({ id, name }) => ({ id, name })),
      ...(info.reasoning?.defaultEffort === undefined ? {} : { defaultEffort: info.reasoning.defaultEffort }),
    }
  }

  async function generate(data, signal) {
    const sessionId = typeof data.sessionId === 'string' ? data.sessionId.trim() : ''
    if (sessionId === '') {
      throw new RenameError('invalid-input', 'A sessionId is required.')
    }
    const override = data.route === undefined ? undefined : checkRoute(data.route)
    const input = await ctx.sessionQuery.inspectSession(
      sessionId,
      session => readSessionInput(ctx, session),
      signal,
    )
    const route = resolveRoute(config, input, override)
    if (route === undefined) {
      throw new RenameError('no-route', 'no model route is configured, recorded for this session, or set as default')
    }
    return generateTitle(ctx, input, route, signal)
  }

  return {
    close() {
      lifetime.abort()
    },

    async dispatch(action, data, { signal } = {}) {
      signal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal
      try {
        if (data == null) data = {}
        if (typeof data !== 'object' || Array.isArray(data)) {
          throw new RenameError('invalid-input', 'Rename action data must be an object.')
        }
        let value
        switch (action) {
          case 'config.read':
            value = await readConfig()
            break
          case 'config.save':
            value = await saveConfig(data)
            break
          case 'models':
            value = await catalog()
            break
          case 'modelInfo': {
            const route = checkRoute(data)
            value = await modelInfo(route, signal)
            break
          }
          case 'generate':
            value = await generate(data, signal)
            break
          default:
            throw new RenameError('unknown-action', 'Unknown rename action.')
        }
        return { ok: true, value }
      } catch (error) {
        if (!(error instanceof RenameError)) {
          if (signal.aborted) return { ok: false, error: { code: 'aborted', message: 'The rename operation was cancelled.' } }
          return { ok: false, error: { code: 'internal', message: 'The rename operation failed.' } }
        }
        const { code, message } = error
        return { ok: false, error: { code, message } }
      }
    },
  }
}
