import type { ProductEvent } from '@code-aio/code-aio-client-product-analytics/types'
/** Native welcome operations using the shared Web authentication and RPC APIs. */

import { randomUUID } from 'node:crypto'
import type { WelcomeLocalModel } from './welcome-api.ts'

/** Metadata needed before the native entry or workspace becomes visible. */
export interface WelcomeState {
  /** Some configured model provider has a stored credential. */
  readonly hasApiKey: boolean
  /** A local model is installed. */
  readonly hasLocalModel: boolean
  readonly localePreference: string | null
}

/** Narrow operations available to the native welcome flow. */
export interface DesktopWelcomeBackend {
  /** @returns the current Host policy; every read observes live configuration. */
  analyticsEnabled(): Promise<boolean>
  /** @param event - desktop-owned fields. @returns after local Host intake. */
  report(event: ProductEvent): Promise<void>
  /** @returns Configured-key presence and the shared language preference, without credential values. */
  read(): Promise<WelcomeState>
  /** @returns The saved UI language without account or provider requests. */
  readLocalePreference(): Promise<string | null>
  /** The Host's local model, absent when this build does not mount it. */
  readonly localModel: {
    /** @returns the safe state subset, or undefined without a local model controller. */
    read(): Promise<WelcomeLocalModel | undefined>
    /** @returns after the Host accepted the first-run download. */
    start(): Promise<void>
    /** @returns after the first-run download stopped; starting again resumes it. */
    cancel(): Promise<void>
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Project the Host's llama.cpp state onto what the welcome window shows.
 * @param value - `llamaCpp/readState` result.
 * @returns the safe subset; paths, keys and logs are not copied.
 * @throws Error when the result is not a llama.cpp state.
 */
export function welcomeLocalModel(value: unknown): WelcomeLocalModel {
  if (!record(value) || typeof value.phase !== 'string' || !record(value.model) || typeof value.model.name !== 'string'
    || typeof value.model.modelBytes !== 'number') {
    throw new Error('desktop welcome: invalid local model state')
  }
  const progress = value.progress
  return {
    phase: value.phase, name: value.model.name, totalBytes: value.model.modelBytes,
    ...record(progress) && typeof progress.receivedBytes === 'number' && typeof progress.totalBytes === 'number'
      && typeof progress.bytesPerSecond === 'number'
      ? { progress: { receivedBytes: progress.receivedBytes, totalBytes: progress.totalBytes, bytesPerSecond: progress.bytesPerSecond } }
      : {},
    ...typeof value.error === 'string' ? { error: value.error } : {},
  }
}

/**
 * Connect the native HTTP client to the Desktop Host; every request sends `cookie` explicitly and uses no cookie jar.
 * @param hostUrl - URL of the running Desktop Host; only its origin is used.
 * @param cookie - Cookie header returned by `authenticateWebHost` for this Host.
 * @param send - HTTP client for Host requests.
 * @returns metadata reads and local model operations over standard RPC.
 */
export function connectDesktopWelcome(
  hostUrl: string,
  cookie: string,
  send: (input: string, init?: RequestInit) => Promise<Response> = fetch,
): DesktopWelcomeBackend {
  const origin = new URL(hostUrl).origin
  const invoke = async (
    request: { namespace: string; method: string; args: Record<string, unknown> },
    signal?: AbortSignal,
  ): Promise<unknown> => {
    const rpcId = randomUUID()
    const method = `${request.namespace}/${request.method}`
    const response = await send(new URL(`/api/${method}`, origin).href, {
      method: 'POST', redirect: 'error', ...(signal === undefined ? {} : { signal }),
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args: request.args } }),
    })
    if (!response.ok) throw new Error('desktop welcome: Web request failed')
    const envelope: unknown = await response.json()
    if (!record(envelope) || envelope.type !== 'server-response' || envelope.rpcId !== rpcId
      || !record(envelope.result) || envelope.result.ok !== true) {
      throw new Error('desktop welcome: Web RPC failed')
    }
    return envelope.result.value
  }
  const describeSettings = async (): Promise<unknown[]> => {
    const settings = await invoke({ namespace: 'settings', method: 'describe', args: {} })
    if (!record(settings) || !Array.isArray(settings.namespaces)) throw new Error('desktop welcome: missing settings namespaces')
    return settings.namespaces as unknown[]
  }
  const localePreference = (namespaces: unknown[]): string | null => {
    const locale: unknown = namespaces.find((item: unknown) => record(item) && item.ns === 'locale')
    if (!record(locale) || !record(locale.value)
      || (locale.value.preference !== undefined && typeof locale.value.preference !== 'string')) {
      throw new Error('desktop welcome: invalid locale preference')
    }
    return locale.value.preference ?? null
  }
  /** @returns the Host's llama.cpp state, or undefined when the build mounts no local model controller. */
  const localState = async (): Promise<Record<string, unknown> | undefined> => {
    try {
      const value = await invoke({ namespace: 'llamaCpp', method: 'readState', args: {} })
      return record(value) ? value : undefined
    } catch {
      // A build without the local model controller answers this RPC with a failure.
      return undefined
    }
  }
  const read = async (): Promise<WelcomeState> => {
    const namespaces = await describeSettings()
    const providers = await invoke({ namespace: 'llm', method: 'listConfigurableProviders', args: {} })
    if (!Array.isArray(providers)) throw new Error('desktop welcome: invalid provider directory')
    const refs = providers.flatMap((provider: unknown) => {
      if (!record(provider) || typeof provider.settingsNs !== 'string' || !Array.isArray(provider.settingsPath)) {
        throw new Error('desktop welcome: invalid provider settings address')
      }
      const namespace: unknown = namespaces.find((item: unknown) => record(item) && item.ns === provider.settingsNs)
      let value: unknown = record(namespace) ? namespace.value : undefined
      for (const key of provider.settingsPath as unknown[]) {
        if (typeof key !== 'string') throw new Error('desktop welcome: invalid provider settings path')
        value = record(value) ? value[key] : undefined
      }
      return record(value) && typeof value.apiKeyEnv === 'string' ? [value.apiKeyEnv] : []
    })
    const unique = [...new Set(refs)]
    const states: Record<string, unknown> = {}
    // credentials.describe accepts at most 64 references per request.
    for (let offset = 0; offset < unique.length; offset += 64) {
      const batch = await invoke({ namespace: 'credentials', method: 'describe', args: { refs: unique.slice(offset, offset + 64) } })
      if (!record(batch)) throw new Error('desktop welcome: invalid credential metadata')
      Object.assign(states, batch)
    }
    const local = await localState()
    return {
      hasApiKey: Object.values(states).some(value => record(value) && value.configured === true),
      hasLocalModel: local !== undefined && Array.isArray(local.models) && local.models.length > 0,
      localePreference: localePreference(namespaces),
    }
  }
  return {
    read,
    localModel: {
      async read() {
        const value = await localState()
        return value === undefined ? undefined : welcomeLocalModel(value)
      },
      async start() { await invoke({ namespace: 'llamaCpp', method: 'beginInstall', args: {} }) },
      async cancel() { await invoke({ namespace: 'llamaCpp', method: 'cancelInstall', args: {} }) },
    },
    async analyticsEnabled() {
      const enabled = await invoke({ namespace: 'productAnalytics', method: 'enabled', args: {} }, AbortSignal.timeout(1000))
      if (typeof enabled !== 'boolean') throw new Error('desktop analytics: invalid collection policy')
      return enabled
    },
    async report(event) { await invoke({ namespace: 'productAnalytics', method: 'report', args: { event } }, AbortSignal.timeout(1000)) },
    async readLocalePreference() {
      return localePreference(await describeSettings())
    },
  }
}
