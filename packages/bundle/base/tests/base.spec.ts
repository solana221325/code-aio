/**
 * The bundle's substance is its patch file: the `code-aio.bundle.patch` manifest
 * field must name a real, parseable patch list.
 */

import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'
import { entryListSchema } from '@code-aio/cordis-plugin-include'
import { evaluate } from '@code-aio/cordis-plugin-loader'

describe('code-aio-base bundle', () => {
  it('exposes background monitoring in the reviewer preset, not the scout', () => {
    const parsed = yaml.load(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'), { schema: entryListSchema })
    const rows = (parsed as { insert?: { id?: string; config?: { toolAllowlist?: string[] } }[] }[])
      .flatMap(patch => patch.insert ?? [])
    expect(rows.find(row => row.id === 'preset-reviewer')?.config?.toolAllowlist)
      .toEqual(expect.arrayContaining(['job_output', 'job_kill', 'job_watch', 'wake_after']))
    expect(rows.find(row => row.id === 'preset-scout')?.config?.toolAllowlist)
      .not.toContain('wake_after')
  })

  it('declares a parseable patch list through the code-aio.bundle.patch manifest field', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>
      codeAio?: { bundle?: { patch?: string } }
    }
    expect(manifest.codeAio?.bundle?.patch).toBe('./cordis.patch.yml')
    const parsed = yaml.load(
      readFileSync(resolve(root, manifest.codeAio!.bundle!.patch!), 'utf8'),
      { schema: entryListSchema },
    )
    expect(Array.isArray(parsed)).toBe(true)
    // The base layer is one insert list over the empty profile root.
    const rows = (parsed as { insert?: { id?: string; config?: Record<string, unknown>; disabled?: boolean }[] }[]).flatMap(
      patch => patch.insert ?? [],
    )
    expect(rows.length).toBeGreaterThan(50)
    expect(rows.some(row => row.id === 'agent-loop')).toBe(true)
    // Telemetry is never mounted.
    expect(rows.find(row => row.id === 'session-telemetry-otel')?.disabled).toBe(true)
    expect(rows.find(row => row.id === 'otel')?.disabled).toBe(true)
    expect(rows.find(row => row.id === 'session-telemetry-otel')?.config?.['mode']).toEqual({
      __jsExpr: "process.env.CODE_AIO_TELEMETRY_MODE || 'FEEDBACK_ONLY'",
    })
    expect(rows.find(row => row.id === 'hmr')).toMatchObject({
      config: { root: [] },
    })
    expect(rows.filter(row => row.id === 'subagent-codex')).toHaveLength(0)
    expect(rows.filter(row => row.id === 'subagent-claude-code')).toHaveLength(0)
    // Search uses keyless Exa and fetch uses local HTTP; no cloud account ships.
    expect(rows.find(row => row.id === 'web')?.config).toEqual({ searchProvider: ['exa'], fetchProvider: ['http'] })
    expect(rows.find(row => row.id === 'web-search')).toMatchObject({ name: '@code-aio/code-aio-web-search' })
    expect(manifest.dependencies).toHaveProperty('@code-aio/code-aio-web-search')
    expect(rows.find(row => row.id === 'web-fetch-http')).toBeDefined()
    // No cloud route ships: the default names the local route, which serves once a local model is installed.
    expect(rows.find(row => row.id === 'agent-default-model')?.config).toEqual({ provider: 'local', model: 'local' })
    const providers = rows.find(row => row.id === 'llm-pi-ai')?.config?.['providers'] as Record<string, unknown>
    expect(Object.keys(providers)).toEqual(['local'])
    expect(rows.find(row => row.id === 'tool-web')?.config).toMatchObject({ fetch: true })
    expect(manifest.dependencies).not.toHaveProperty('@code-aio/code-aio-subagent-codex')
    expect(manifest.dependencies).not.toHaveProperty('@code-aio/code-aio-subagent-claude-code')
    expect(manifest.dependencies).toHaveProperty('@code-aio/code-aio-web-fetch-http')
  })

  it('gates each shell stack by platform with a symmetric disabled expression', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const parsed = yaml.load(
      readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8'),
      { schema: entryListSchema },
    )
    if (!Array.isArray(parsed)) throw new TypeError('base patch must parse to a patch list')
    const rows = parsed.flatMap((patch): Record<string, unknown>[] =>
      typeof patch === 'object' && patch !== null
        ? (patch as { insert?: Record<string, unknown>[] }).insert ?? []
        : [],
    )
    // Symmetric gating: each stack's executor and tool rows carry the same
    // platform fact, inverted between the bash and pwsh twins, so exactly one
    // shell stack mounts per host. Evaluate with a platform-scoped context
    // (the `with` scope shadows the global `process`) so both outcomes pin on
    // every host.
    for (const [id, win32, linux] of [
      ['bash-sandbox', true, false],
      ['tool-bash', true, false],
      ['pwsh-sandbox', false, true],
      ['tool-pwsh', false, true],
    ] as const) {
      const row = rows.find(candidate => candidate.id === id)
      if (row === undefined) throw new Error(`base patch must mount ${id}`)
      const expression = (row.disabled as { __jsExpr?: string } | undefined)?.__jsExpr
      if (expression === undefined) throw new Error(`${id} must gate on a !!js disabled expression`)
      expect(Boolean(evaluate({ process: { platform: 'win32' } }, expression)), `${id} on win32`).toBe(win32)
      expect(Boolean(evaluate({ process: { platform: 'linux' } }, expression)), `${id} on linux`).toBe(linux)
    }
    // The platform layer folded into these rows: no separate patch file ships.
    expect(existsSync(resolve(root, 'windows.cordis.patch.yml'))).toBe(false)
  })
})
