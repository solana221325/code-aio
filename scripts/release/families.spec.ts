/** Release family discovery, publish order, tag naming, and the bump judgements. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { officialClientBuildEnvironment, writeClientBuildRecord } from '../client-build-environment.ts'
import { ON_DEMAND_BUNDLES } from '../../packages/util/official-bundles/src/bundles.ts'
import { releaseFamily, type ReleaseMember } from './families.ts'
import { compareVersions, nextVendorVersion, planShared, reachesPayload } from './bump.ts'

/**
 * A release member standing in for a manifest on disk.
 * @param directory - repository-relative package directory.
 * @param name - package name.
 * @param manifest - manifest fields the subject reads.
 * @returns The member.
 */
function member(directory: string, name: string, manifest: Record<string, unknown> = {}): ReleaseMember {
  return { directory, name, version: '0.0.1', manifest }
}

const roots: string[] = []

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function buildFixture(environment: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'code-aio-release-build-'))
  roots.push(root)
  write(join(root, 'package.json'), `${JSON.stringify({ version: environment.CODE_AIO_CLIENT_VERSION ?? '0.0.1' })}\n`)
  write(join(root, 'apps/web/dist/index.html'), '<main></main>')
  write(join(root, 'packages/client/example/lib/client.js'), 'module.exports = {}\n')
  writeClientBuildRecord(root, environment)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

describe('release families', () => {
  it('publishes all current experimental packages', () => {
    const members = releaseFamily('code-aio').members(resolve(import.meta.dirname, '../..'))

    expect(members
      .filter(member => member.directory.startsWith('packages/experimental/'))
      .map(member => member.name)).toEqual([
      '@code-aio/code-aio-action-cards',
      '@code-aio/code-aio-experimental-api-speech-to-text',
      '@code-aio/code-aio-experimental-auto-review',
      '@code-aio/code-aio-experimental-badge-skill-bundle',
      '@code-aio/code-aio-experimental-browser-use-chrome-devtools-mcp',
      '@code-aio/code-aio-experimental-browser-use-playwright-mcp',
      '@code-aio/code-aio-experimental-browser-use-runtime',
      '@code-aio/code-aio-experimental-browser-use-stagehand-native',
      '@code-aio/code-aio-experimental-claude-code-mods',
      '@code-aio/code-aio-client-ui-action-cards',
      '@code-aio/code-aio-experimental-client-ui-claude-code-mods',
      '@code-aio/code-aio-experimental-client-ui-cot-translation',
      '@code-aio/code-aio-client-ui-creation-recommendations',
      '@code-aio/code-aio-experimental-client-ui-forge',
      '@code-aio/code-aio-client-ui-plugin-recommendations',
      '@code-aio/code-aio-experimental-client-ui-stats',
      '@code-aio/code-aio-experimental-client-ui-voice-input',
      '@code-aio/code-aio-experimental-computer-use-cua-driver-mcp',
      '@code-aio/code-aio-experimental-computer-use-cua-driver-native',
      '@code-aio/code-aio-experimental-cot-translation-bundle',
      '@code-aio/code-aio-creation-recommendations',
      '@code-aio/code-aio-cua-bundle',
      '@code-aio/code-aio-experimental-cua-macos',
      '@code-aio/code-aio-cua',
      '@code-aio/code-aio-experimental-forge-bundle',
      '@code-aio/code-aio-experimental-forge-github',
      '@code-aio/code-aio-experimental-forge-session',
      '@code-aio/code-aio-experimental-forge',
      '@code-aio/code-aio-hook-protocol',
      '@code-aio/code-aio-hooks-claude-code',
      '@code-aio/code-aio-hooks-codex',
      '@code-aio/code-aio-experimental-inspector-profile',
      '@code-aio/code-aio-experimental-inspector',
      '@code-aio/code-aio-experimental-liveshare-protocol',
      '@code-aio/code-aio-experimental-liveshare',
      '@code-aio/code-aio-personalized-recommendations',
      '@code-aio/code-aio-experimental-plugin-market-bundle',
      '@code-aio/code-aio-plugin-recommendations',
      '@code-aio/code-aio-experimental-ptc-runtime-python',
      '@code-aio/code-aio-experimental-ralph-bundle',
      '@code-aio/code-aio-experimental-session-inspector',
      '@code-aio/code-aio-experimental-session-search',
      '@code-aio/code-aio-session-title-all-prompts-llm',
      '@code-aio/code-aio-experimental-session-titles-bundle',
      '@code-aio/code-aio-skill-badge',
      '@code-aio/code-aio-experimental-speech-to-text-sensevoice',
      '@code-aio/code-aio-experimental-speech-to-text',
      '@code-aio/code-aio-experimental-subagent-oar',
      '@code-aio/code-aio-experimental-terminal-bundle',
      '@code-aio/code-aio-tool-ralph',
      '@code-aio/code-aio-tool-session-query',
      '@code-aio/code-aio-experimental-tool-subagent-oar',
      '@code-aio/code-aio-tool-terminal',
      '@code-aio/code-aio-experimental-tool-worktree',
      '@code-aio/code-aio-experimental-translator',
      '@code-aio/code-aio-experimental-voice-input-bundle',
      '@code-aio/code-aio-webhook-github',
      '@code-aio/code-aio-webhook',
      '@code-aio/code-aio-experimental-webworker-packer',
      '@code-aio/code-aio-experimental-webworker-runtime',
      '@code-aio/code-aio-experimental-worktree',
    ])
  })

  it('excludes private applications from the publish set', () => {
    const root = mkdtempSync(join(tmpdir(), 'code-aio-release-private-'))
    roots.push(root)
    write(join(root, 'apps/public/package.json'), '{"name":"@code-aio/code-aio-public","version":"0.0.1"}\n')
    write(join(root, 'apps/private/package.json'), '{"name":"@code-aio/code-aio-private","version":"0.0.1","private":true}\n')

    expect(releaseFamily('code-aio').members(root).map(entry => entry.name)).toEqual(['@code-aio/code-aio-public'])
  })

  it('publishes unlisted experimental packages while retaining private exclusions', () => {
    const root = mkdtempSync(join(tmpdir(), 'code-aio-release-experimental-'))
    roots.push(root)
    write(join(root, 'packages/experimental/prototype/package.json'), JSON.stringify({
      name: '@code-aio/code-aio-experimental-prototype',
      version: '0.0.1',
      publishConfig: { access: 'public' },
    }))
    write(join(root, 'packages/experimental/inspector/package.json'), JSON.stringify({
      name: '@code-aio/code-aio-experimental-inspector',
      version: '0.0.1',
      private: true,
    }))

    expect(releaseFamily('code-aio').members(root).map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-experimental-prototype',
    ])
  })

  it('bumps private code-aio workspaces without adding release tags', () => {
    const root = mkdtempSync(join(tmpdir(), 'code-aio-release-version-'))
    roots.push(root)
    write(join(root, 'package.json'), '{"version":"0.0.1"}\n')
    write(join(root, 'apps/desktop/package.json'), '{"version":"0.0.1","private":true}\n')
    write(join(root, 'packages/experimental/prototype/package.json'), '{"version":"0.0.1","private":true}\n')
    write(join(root, 'packages/core/unselected/package.json'), '{"version":"0.0.1"}\n')

    const codeAio = releaseFamily('code-aio')
    const published = member('packages/core/published', '@code-aio/code-aio-published')
    const { planned } = planShared(codeAio, root, [published], '0.0.2')

    expect(planned.map(entry => ({ path: entry.manifestPath, tag: entry.tag }))).toEqual([
      { path: 'package.json', tag: undefined },
      { path: 'packages/core/published/package.json', tag: 'code-aio-v0.0.2' },
      { path: 'apps/desktop/package.json', tag: undefined },
      { path: 'packages/experimental/prototype/package.json', tag: undefined },
    ])
  })

  it.each(['0.0.2-alpha.1', '0.0.2-canary.1', '0.0.2-rc.1'])(
    'accepts the explicit code-aio prerelease version %s',
    (version) => {
      const root = mkdtempSync(join(tmpdir(), 'code-aio-release-prerelease-'))
      roots.push(root)
      write(join(root, 'package.json'), '{"version":"0.0.1"}\n')

      const codeAio = releaseFamily('code-aio')
      const published = member('packages/core/published', '@code-aio/code-aio-published')
      const plan = planShared(codeAio, root, [published], version)

      expect(plan.version).toBe(version)
      expect(plan.planned[1]?.tag).toBe(`code-aio-v${version}`)
    },
  )

  it('names one tag for the whole code-aio family and one per vendored package', () => {
    const codeAio = releaseFamily('code-aio')
    const vendor = releaseFamily('vendor')
    const cli = member('apps/cli', '@code-aio/code-aio')
    const cordis = { ...member('vendor/cordis', '@code-aio/cordis'), version: '4.0.1' }

    expect(codeAio.tagFor(cli)).toBe('code-aio-v0.0.1')
    expect(vendor.tagFor(cordis)).toBe('vendor-cordis-v4.0.1')
    // The prefix is constructed, not recovered from a tag: a version with a
    // hyphen would defeat any suffix-stripping.
    expect(vendor.tagPrefixFor({ ...cordis, version: '4.0.0-rc.7' })).toBe('vendor-cordis-v')
    expect(vendor.tagFor({ ...cordis, version: '4.0.0-rc.7' })).toBe('vendor-cordis-v4.0.0-rc.7')
  })

  it('assigns alpha and canary dist-tags only to code-aio releases', () => {
    const codeAio = releaseFamily('code-aio')
    const vendor = releaseFamily('vendor')

    expect(codeAio.distTagForVersion('0.0.2-alpha.1')).toBe('alpha')
    expect(codeAio.distTagForVersion('0.0.2-canary.1')).toBe('canary')
    expect(codeAio.distTagForVersion('0.0.2-rc.1')).toBe('next')
    expect(codeAio.distTagForVersion('0.0.2')).toBeUndefined()
    expect(vendor.distTagForVersion('4.0.1-alpha.1')).toBe('next')
    expect(vendor.distTagForVersion('4.0.1-canary.1')).toBe('next')
  })

  it('rejects a family whose members disagree on the shared version', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [member('apps/cli', '@code-aio/code-aio'), { ...member('apps/web', '@code-aio/code-aio-web-frontend'), version: '0.0.2' }]

    expect(() => { codeAio.verifyVersions(members) }).toThrow(/must share one version/)
    expect(() => { codeAio.verifyVersions([members[0]!]) }).not.toThrow()
  })

  it('accepts independent vendored versions and rejects an unpublishable one', () => {
    const vendor = releaseFamily('vendor')
    const members = [
      { ...member('vendor/cordis', '@code-aio/cordis'), version: '4.0.1' },
      { ...member('vendor/cosmokit', '@code-aio/cosmokit'), version: '1.8.2' },
    ]

    expect(() => { vendor.verifyVersions(members) }).not.toThrow()
    expect(() => { vendor.verifyVersions([{ ...members[0]!, version: 'latest' }]) }).toThrow(/unpublishable version/)
  })

  it('requires a current official client build only for code-aio artifacts', () => {
    const codeAio = releaseFamily('code-aio')
    const vendor = releaseFamily('vendor')
    const officialEnvironment = officialClientBuildEnvironment(resolve(import.meta.dirname, '../..'))
    vi.stubEnv('CODE_AIO_CLIENT_COMMIT_HASH', officialEnvironment.CODE_AIO_CLIENT_COMMIT_HASH)
    const official = buildFixture(officialEnvironment)
    const defaultBuild = buildFixture({})
    const missing = join(defaultBuild, 'missing')
    write(join(missing, 'package.json'), `${JSON.stringify({ version: officialEnvironment.CODE_AIO_CLIENT_VERSION })}\n`)

    expect(() => { codeAio.verifyBuildArtifacts(official) }).not.toThrow()
    expect(() => { codeAio.verifyBuildArtifacts(defaultBuild) }).toThrow(/CODE_AIO_CLIENT_TITLE/)
    expect(() => { codeAio.verifyBuildArtifacts(missing) }).toThrow(/record.*missing/)
    expect(() => { vendor.verifyBuildArtifacts(missing) }).not.toThrow()

    write(join(official, 'packages/client/example/lib/client.js'), 'module.exports = { changed: true }\n')
    expect(() => { codeAio.verifyBuildArtifacts(official) }).toThrow(/artifacts differ/)
  })

  it('publishes a dependency before its consumer, and orders ties by name', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/consumer', '@code-aio/code-aio-consumer', { dependencies: { '@code-aio/code-aio-library': 'workspace:^' } }),
      member('packages/a/library', '@code-aio/code-aio-library'),
      member('packages/a/zebra', '@code-aio/code-aio-zebra'),
    ]

    expect(codeAio.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-library',
      '@code-aio/code-aio-consumer',
      '@code-aio/code-aio-zebra',
    ])
  })

  it('publishes on-demand catalog members before code-aio without adding installed dependencies', () => {
    const codeAio = member('apps/cli', '@code-aio/code-aio')
    const providers = ON_DEMAND_BUNDLES.map(name => member(`packages/subagent/${name}`, name))
    const plan = releaseFamily('code-aio').publishOrder([codeAio, ...providers])
    expect(plan.order.map(entry => entry.name)).toEqual([...ON_DEMAND_BUNDLES.toSorted(), codeAio.name])
    expect(codeAio.manifest).toEqual({})
    expect(plan.droppedPeerEdges).toEqual([])
  })

  it('rejects an advertised provider missing from the public release family', () => {
    expect(() => releaseFamily('code-aio').publishOrder([member('apps/cli', '@code-aio/code-aio')]))
      .toThrow('Official catalog prerequisite')
  })

  it('keeps catalog prerequisites ahead of a code-aio peer declaration', () => {
    const codeAio = member('apps/cli', '@code-aio/code-aio')
    const providers = ON_DEMAND_BUNDLES.map(name => member(`packages/subagent/${name}`, name, {
      peerDependencies: { '@code-aio/code-aio': 'workspace:*' },
    }))
    const plan = releaseFamily('code-aio').publishOrder([codeAio, ...providers])
    expect(plan.order.map(entry => entry.name)).toEqual([...ON_DEMAND_BUNDLES.toSorted(), codeAio.name])
    expect(plan.droppedPeerEdges).toEqual(ON_DEMAND_BUNDLES.toSorted().map(name => ({ consumer: name, peer: codeAio.name })))
  })

  it.each(['dependencies', 'optionalDependencies', 'peerDependencies'])(
    'requires exact packed Code AIO %s while preserving external ranges', (section) => {
      const pkg = member('packages/example/provider', '@code-aio/code-aio-provider')
      const family = releaseFamily('code-aio')
      const manifest = { name: pkg.name, version: pkg.version, [section]: { '@code-aio/code-aio-tools': pkg.version, external: '^4.0.0' } }
      expect(() => { family.validatePackedManifest(pkg, manifest) }).not.toThrow()
      for (const range of ['workspace:*', '^0.0.1', '~0.0.1', '0.0.2', '*']) {
        expect(() => { family.validatePackedManifest(pkg, { ...manifest, [section]: { '@code-aio/code-aio-tools': range } }) })
          .toThrow(`packed ${section}.@code-aio/code-aio-tools must equal`)
      }
    },
  )

  it('checks packed identities and preserves independent vendor versions', () => {
    const pkg = member('vendor/example', '@code-aio/example')
    const family = releaseFamily('vendor')
    expect(() => { family.validatePackedManifest(pkg, { name: pkg.name, version: pkg.version, dependencies: { '@code-aio/code-aio-tools': '^4.0.0' } }) })
      .not.toThrow()
    expect(() => { family.validatePackedManifest(pkg, { name: '@code-aio/other', version: pkg.version }) }).toThrow('packed identity')
    expect(() => { family.validatePackedManifest(pkg, { name: pkg.name, version: '0.0.2' }) }).toThrow('packed identity')
  })

  it('reports a runtime dependency cycle instead of emitting an arbitrary order', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/left', '@code-aio/code-aio-left', { dependencies: { '@code-aio/code-aio-right': 'workspace:^' } }),
      member('packages/a/right', '@code-aio/code-aio-right', { dependencies: { '@code-aio/code-aio-left': 'workspace:^' } }),
    ]

    expect(() => { codeAio.publishOrder(members) }).toThrow(/dependency cycle/)
  })

  it('publishes a peer before its consumer', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/consumer', '@code-aio/code-aio-consumer', { peerDependencies: { '@code-aio/code-aio-zebra': 'workspace:^' } }),
      member('packages/a/zebra', '@code-aio/code-aio-zebra'),
    ]

    // Name order alone would place the consumer first; the peer edge moves it.
    expect(codeAio.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-zebra',
      '@code-aio/code-aio-consumer',
    ])
  })

  it('orders around a peer cycle rather than refusing to publish, and reports the edge it dropped', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/left', '@code-aio/code-aio-left', { peerDependencies: { '@code-aio/code-aio-right': 'workspace:^' } }),
      member('packages/a/right', '@code-aio/code-aio-right', { peerDependencies: { '@code-aio/code-aio-left': 'workspace:^' } }),
    ]

    // Sibling packages declare each other as peers, and npm treats an unmet peer
    // as a warning, so this pair has to publish rather than fail the release.
    const plan = codeAio.publishOrder(members)
    expect(plan.order.map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-right',
      '@code-aio/code-aio-left',
    ])
    // One of the two edges has to give, and which one it is belongs in the log.
    expect(plan.droppedPeerEdges).toEqual([
      { consumer: '@code-aio/code-aio-right', peer: '@code-aio/code-aio-left' },
    ])
  })

  it('honours an install edge even when a peer cycle surrounds it', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/base', '@code-aio/code-aio-base', { peerDependencies: { '@code-aio/code-aio-consumer': 'workspace:^' } }),
      member('packages/a/consumer', '@code-aio/code-aio-consumer', {
        dependencies: { '@code-aio/code-aio-base': 'workspace:^' },
        peerDependencies: { '@code-aio/code-aio-base': 'workspace:^' },
      }),
    ]

    // The install edge is absolute: base publishes first, and the peer edge that
    // would reverse it is the one dropped.
    const plan = codeAio.publishOrder(members)
    expect(plan.order.map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-base',
      '@code-aio/code-aio-consumer',
    ])
    expect(plan.droppedPeerEdges).toEqual([
      { consumer: '@code-aio/code-aio-base', peer: '@code-aio/code-aio-consumer' },
    ])
  })

  it('refuses an order that would publish a consumer before a dependency it installs', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/alpha', '@code-aio/code-aio-alpha', { peerDependencies: { '@code-aio/code-aio-bravo': 'workspace:^' } }),
      member('packages/a/bravo', '@code-aio/code-aio-bravo', { peerDependencies: { '@code-aio/code-aio-charlie': 'workspace:^' } }),
      member('packages/a/charlie', '@code-aio/code-aio-charlie', { dependencies: { '@code-aio/code-aio-alpha': 'workspace:^' } }),
    ]

    // A cycle of two peer edges closed by one install edge: dropping a peer edge
    // would order this, and the traversal drops the install edge instead. That
    // order would publish charlie before the alpha it installs, so it is refused
    // here rather than published.
    expect(() => { codeAio.publishOrder(members) })
      .toThrow(/no publish order honours @code-aio\/code-aio-charlie -> @code-aio\/code-aio-alpha/)
  })

  it('ignores devDependencies when ordering', () => {
    const codeAio = releaseFamily('code-aio')
    const members = [
      member('packages/a/alpha', '@code-aio/code-aio-alpha', { devDependencies: { '@code-aio/code-aio-zebra': 'workspace:^' } }),
      member('packages/a/zebra', '@code-aio/code-aio-zebra'),
    ]

    // A dev dependency is absent from the published package, so it must not move
    // the consumer behind it.
    expect(codeAio.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@code-aio/code-aio-alpha',
      '@code-aio/code-aio-zebra',
    ])
  })

  it('applies the harness payload policy to code-aio and keeps upstream payloads for vendored packages', () => {
    const codeAio = releaseFamily('code-aio')
    const vendor = releaseFamily('vendor')
    const harness = member('packages/a/library', '@code-aio/code-aio-library')
    const vendored = member('vendor/cordis', '@code-aio/cordis')

    expect(() => { codeAio.validatePayload(harness, ['package/lib/index.js', 'package/src/index.ts']) })
      .toThrow(/publishes source file/)
    expect(() => { vendor.validatePayload(vendored, ['package/lib/index.js', 'package/src/index.ts']) }).not.toThrow()
    expect(() => { vendor.validatePayload(vendored, []) }).toThrow(/empty tarball/)
  })

  it('drives the installed entry only for the family that publishes one', () => {
    expect(releaseFamily('code-aio').installedEntry).toEqual({ packageName: '@code-aio/code-aio', binPath: 'lib/bin.js' })
    expect(releaseFamily('vendor').installedEntry).toBeUndefined()
  })

  it('rejects an unknown family identifier', () => {
    expect(() => { releaseFamily('native') }).toThrow(/unknown release family/)
  })
})

describe('vendored version baseline', () => {
  it('drops an upstream prerelease segment and increments the patch', () => {
    expect(nextVendorVersion('4.0.0-rc.7', undefined)).toBe('4.0.1')
    expect(nextVendorVersion('1.0.0-rc.5', undefined)).toBe('1.0.1')
    expect(nextVendorVersion('1.8.1', undefined)).toBe('1.8.2')
  })

  it('increments from the last published version when a re-sync restored a lower one', () => {
    // Upstream moved rc.7 -> rc.8 after this repository published 4.0.1;
    // incrementing the manifest alone would name 4.0.1 a second time.
    expect(nextVendorVersion('4.0.0-rc.8', '4.0.1')).toBe('4.0.2')
    expect(nextVendorVersion('4.1.0', '4.0.1')).toBe('4.1.1')
  })

  it('appends a rehearsal prerelease without consuming its release numbers', () => {
    // A rehearsal burns 4.0.1-rc.1 and leaves 4.0.1 free, so the stable release
    // that follows takes those same numbers instead of skipping to 4.0.2.
    expect(nextVendorVersion('4.0.0-rc.7', undefined, 'rc.1')).toBe('4.0.1-rc.1')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1-rc.1', 'rc.2')).toBe('4.0.1-rc.2')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1-rc.1')).toBe('4.0.1')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1')).toBe('4.0.2')
  })
})

describe('version precedence', () => {
  it('orders alpha, canary, and release-candidate versions by semver precedence', () => {
    expect(compareVersions('4.0.1-alpha.1', '4.0.1-canary.1')).toBeLessThan(0)
    expect(compareVersions('4.0.1-canary.1', '4.0.1-rc.1')).toBeLessThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1')).toBeLessThan(0)
  })

  it('ranks a release above the prerelease it follows', () => {
    // git --sort=v:refname disagrees, placing 4.0.1-rc.1 above 4.0.1, which is
    // why the newest published version is chosen here rather than by git.
    expect(compareVersions('4.0.1', '4.0.1-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1')).toBeLessThan(0)
  })

  it('compares numeric prerelease fields numerically', () => {
    expect(compareVersions('4.0.1-rc.10', '4.0.1-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.2', '4.0.1-rc.10')).toBeLessThan(0)
  })

  it('ranks a numeric field below an alphanumeric one, and a shorter list below a longer', () => {
    expect(compareVersions('4.0.1-1', '4.0.1-alpha')).toBeLessThan(0)
    expect(compareVersions('4.0.1-rc', '4.0.1-rc.1')).toBeLessThan(0)
    expect(compareVersions('4.0.2', '4.0.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1-rc.1')).toBe(0)
  })
})

describe('payload change judgement', () => {
  const sourceShipping = member('vendor/cosmokit', '@code-aio/cosmokit', {
    files: ['lib/index.js', 'lib/types/**/*.d.ts', 'src'],
  })
  const buildOutputOnly = member('vendor/cordis', '@code-aio/cordis', {
    files: ['lib/index.js', 'lib/types/**/*.d.ts', 'bin.js'],
  })

  it('counts the manifest and the files npm always publishes', () => {
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/package.json')).toBe(true)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/README.md')).toBe(true)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/src/index.ts')).toBe(true)
  })

  it('counts build inputs for a package whose payload is build output', () => {
    // cordis publishes lib/ only, and lib/ is not tracked: without this, a real
    // source change reads as "nothing changed" and the next publish fails on a
    // version whose bytes moved.
    expect(reachesPayload(buildOutputOnly, 'vendor/cordis/src/context.ts')).toBe(true)
    expect(reachesPayload(buildOutputOnly, 'vendor/cordis/tsconfig.json')).toBe(true)
  })

  it('ignores paths no tarball carries', () => {
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/tests/unit.spec.ts')).toBe(false)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/CHANGELOG.md')).toBe(false)
    // The README pattern is deliberately loose: over-reporting a change costs one
    // unnecessary patch bump, while under-reporting fails the next publish on a
    // version whose bytes moved.
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/README.i18n.yaml')).toBe(true)
    expect(reachesPayload(member('packages/a/library', '@code-aio/code-aio-library', { files: ['lib/index.js'] }),
      'packages/a/library/tests/library.spec.ts')).toBe(false)
  })
})
