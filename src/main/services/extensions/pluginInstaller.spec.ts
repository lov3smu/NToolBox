import fs from 'fs'
import os from 'os'
import path from 'path'
import zlib from 'zlib'
import { fileURLToPath } from 'url'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../utils/index', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))

vi.mock('./skills', () => ({
  initSkills: vi.fn(),
  installSkill: vi.fn(),
  compareVersions: (a, b) => {
    const parse = (value) =>
      String(value || '0')
        .split('.')
        .map((part) => Number.parseInt(part, 10) || 0)
    const left = parse(a)
    const right = parse(b)
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const diff = (left[index] || 0) - (right[index] || 0)
      if (diff !== 0) return diff
    }
    return 0
  }
}))

vi.mock('./plugins', () => ({
  getPluginDirectory: vi.fn(() => '/tmp/plugins'),
  getPluginRecord: vi.fn(),
  getPluginRecords: vi.fn(async () => []),
  installPluginBundle: vi.fn()
}))

vi.mock('../network', () => ({
  netFetch: vi.fn()
}))

import {
  DEFAULT_REGISTRY,
  MIRROR_REGISTRY,
  checkPluginUpdates,
  extractTarGz,
  findPluginRoot,
  normalizeRegistry,
  parsePluginSource,
  previewPluginBundleSource,
  sanitizeArchivePath,
  updatePlugin
} from './pluginInstaller'
import { getPluginRecord, getPluginRecords, installPluginBundle } from './plugins'
import { netFetch } from '../network'

function octal(value, length) {
  return `${value.toString(8).padStart(length - 1, '0')}\0`
}

function tarHeader(name, size, type = '0') {
  const header = Buffer.alloc(512, 0)
  header.write(name, 0, 100, 'utf8')
  header.write(octal(0o644, 8), 100)
  header.write(octal(0, 8), 108)
  header.write(octal(0, 8), 116)
  header.write(octal(size, 12), 124)
  header.write(octal(0, 12), 136)
  header.write('        ', 148)
  header.write(type, 156)
  header.write('ustar\0', 257)
  header.write('00', 263)
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148)
  return header
}

function buildTarGz(files) {
  const blocks = []
  for (const [name, content] of Object.entries(files)) {
    if (content === null) {
      blocks.push(tarHeader(name, 0, '5'))
      continue
    }
    const data = Buffer.from(content)
    blocks.push(tarHeader(name, data.length), data, Buffer.alloc((512 - (data.length % 512)) % 512))
  }
  blocks.push(Buffer.alloc(1024))
  return zlib.gzipSync(Buffer.concat(blocks))
}

describe('parsePluginSource', () => {
  it('parses npm package names with and without versions', () => {
    expect(parsePluginSource('plugin-name')).toEqual({ kind: 'npm', name: 'plugin-name', version: '' })
    expect(parsePluginSource('plugin-name@1.2.3')).toEqual({ kind: 'npm', name: 'plugin-name', version: '1.2.3' })
    expect(parsePluginSource('@scope/plugin')).toEqual({ kind: 'npm', name: '@scope/plugin', version: '' })
    expect(parsePluginSource('@scope/plugin@latest')).toEqual({
      kind: 'npm',
      name: '@scope/plugin',
      version: 'latest'
    })
  })

  it('parses GitHub repository URLs', () => {
    expect(parsePluginSource('https://github.com/owner/repo')).toEqual({
      kind: 'github',
      owner: 'owner',
      repo: 'repo'
    })
    expect(parsePluginSource('https://www.github.com/owner/repo.git/')).toEqual({
      kind: 'github',
      owner: 'owner',
      repo: 'repo'
    })
  })

  it('rejects unsupported URLs and GitHub sub-paths', () => {
    expect(() => parsePluginSource('https://gitlab.com/owner/repo')).toThrow('仅支持 GitHub')
    expect(() => parsePluginSource('https://github.com/owner')).toThrow('GitHub 地址格式无效')
    expect(() => parsePluginSource('https://github.com/owner/repo/tree/main')).toThrow('不要包含子目录')
  })

  it('parses local and home-relative directories', () => {
    expect(parsePluginSource('/opt/plugins/my-skill')).toEqual({ kind: 'local', path: '/opt/plugins/my-skill' })
    expect(parsePluginSource('~/plugins/my-skill')).toEqual({
      kind: 'local',
      path: path.join(os.homedir(), 'plugins/my-skill')
    })
    expect(parsePluginSource('file:///opt/plugins/my-skill')).toEqual({
      kind: 'local',
      path: fileURLToPath('file:///opt/plugins/my-skill')
    })
  })

  it('rejects unknown input', () => {
    expect(() => parsePluginSource('')).toThrow('请输入插件包名')
    expect(() => parsePluginSource('Plugin Name')).toThrow('无法识别插件来源')
  })
})

describe('normalizeRegistry', () => {
  it('falls back to the default registry and trims trailing slashes', () => {
    expect(normalizeRegistry()).toBe(DEFAULT_REGISTRY)
    expect(normalizeRegistry('')).toBe(DEFAULT_REGISTRY)
    expect(normalizeRegistry('https://registry.npmmirror.com/')).toBe(MIRROR_REGISTRY)
    expect(normalizeRegistry('https://npm.example.com/private/')).toBe('https://npm.example.com/private')
  })

  it('rejects non-http registries', () => {
    expect(() => normalizeRegistry('ftp://registry.example.com')).toThrow('http:// 或 https://')
    expect(() => normalizeRegistry('not a url')).toThrow('安装源地址格式无效')
  })
})

describe('extractTarGz', () => {
  it('extracts regular files and skips directory entries', () => {
    const archive = buildTarGz({
      'package/': null,
      'package/skill.json': '{"name":"demo"}',
      'package/handler.js': 'export default 1'
    })
    const entries = extractTarGz(archive)
    expect(entries.map((entry) => entry.path)).toEqual(['package/skill.json', 'package/handler.js'])
    expect(entries[0].data.toString('utf8')).toBe('{"name":"demo"}')
  })

  it('drops path traversal entries', () => {
    expect(sanitizeArchivePath('../evil.js')).toBe('')
    expect(sanitizeArchivePath('/etc/passwd')).toBe('')
    expect(sanitizeArchivePath('C:\\Windows\\evil.js')).toBe('')
    expect(sanitizeArchivePath('./package/./skill.json')).toBe('package/skill.json')
  })

  it('reports invalid archives', () => {
    expect(() => extractTarGz(Buffer.from('not a gzip'))).toThrow('插件压缩包解压失败')
  })
})

describe('findPluginRoot', () => {
  it('prefers the shallowest skill.json', () => {
    const entries = [
      { path: 'repo-hash/README.md' },
      { path: 'repo-hash/plugins/demo/skill.json' },
      { path: 'repo-hash/skill.json' }
    ]
    expect(findPluginRoot(entries)).toBe('repo-hash')
    expect(findPluginRoot([{ path: 'skill.json' }])).toBe('')
  })

  it('rejects ambiguous packages', () => {
    expect(() =>
      findPluginRoot([{ path: 'repo/plugins/a/skill.json' }, { path: 'repo/plugins/b/skill.json' }])
    ).toThrow('多个 skill.json')
    expect(() => findPluginRoot([{ path: 'repo/README.md' }])).toThrow('未找到 skill.json')
  })
})

function npmResponse(body) {
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) }
}

describe('previewPluginBundleSource', () => {
  it('previews manifest permissions without installing', async () => {
    const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-plugin-preview-'))
    fs.writeFileSync(
      path.join(sourceDir, 'plugin.json'),
      JSON.stringify({
        name: 'demo',
        version: '1.2.0',
        description: '演示插件',
        permissions: ['skills'],
        skills: ['alpha']
      })
    )
    installPluginBundle.mockClear()
    try {
      const result: any = await previewPluginBundleSource(sourceDir)
      expect(result.success).toBe(true)
      expect(result.manifest).toMatchObject({
        name: 'demo',
        version: '1.2.0',
        permissions: [{ id: 'skills', label: '运行插件技能', risk: 'medium' }],
        counts: { skills: 1 }
      })
      expect(installPluginBundle).not.toHaveBeenCalled()
    } finally {
      fs.rmSync(sourceDir, { recursive: true, force: true })
    }
  })
})

describe('checkPluginUpdates', () => {
  it('classifies local and GitHub sources without network access', async () => {
    netFetch.mockClear()
    getPluginRecords.mockResolvedValueOnce([
      { name: 'local-ok', version: '1.0.0', source: 'local', sourcePath: '/opt/local-ok' },
      { name: 'local-missing', version: '1.0.0', source: 'local', sourcePath: '' },
      { name: 'from-github', version: '1.0.0', source: 'github:owner/repo' }
    ])
    const result: any = await checkPluginUpdates()
    expect(result.success).toBe(true)
    expect(result.items.map((item) => [item.name, item.status])).toEqual([
      ['local-ok', 'local'],
      ['local-missing', 'unavailable'],
      ['from-github', 'preview']
    ])
    expect(netFetch).not.toHaveBeenCalled()
  })

  it('compares npm versions against the registry dist-tags', async () => {
    netFetch.mockClear()
    getPluginRecords.mockResolvedValueOnce([{ name: 'demo', version: '1.0.0', source: 'npm:demo@1.0.0' }])
    netFetch.mockResolvedValueOnce(npmResponse({ 'dist-tags': { latest: '1.2.0' } }))
    const result: any = await checkPluginUpdates({ registry: 'https://registry.example.com' })
    expect(result.success).toBe(true)
    expect(result.items[0]).toMatchObject({ name: 'demo', status: 'update', latestVersion: '1.2.0' })
    expect(netFetch).toHaveBeenCalledWith('https://registry.example.com/demo', expect.anything())
  })

  it('uses the registry persisted with the plugin when no registry is passed', async () => {
    netFetch.mockClear()
    getPluginRecords.mockResolvedValueOnce([
      {
        name: 'demo',
        version: '1.0.0',
        source: 'npm:demo@1.0.0',
        registry: 'https://registry.example.com'
      }
    ])
    netFetch.mockResolvedValueOnce(npmResponse({ 'dist-tags': { latest: '1.2.0' } }))
    const result: any = await checkPluginUpdates()
    expect(result.success).toBe(true)
    expect(netFetch).toHaveBeenCalledWith('https://registry.example.com/demo', expect.anything())
  })

  it('marks npm lookup failures as error entries', async () => {
    netFetch.mockClear()
    getPluginRecords.mockResolvedValueOnce([{ name: 'demo', version: '1.0.0', source: 'npm:demo@1.0.0' }])
    netFetch.mockResolvedValueOnce({ ok: false, status: 500, headers: { get: () => null }, text: async () => '' })
    const result: any = await checkPluginUpdates()
    expect(result.success).toBe(true)
    expect(result.items[0]).toMatchObject({ name: 'demo', status: 'error' })
  })
})

describe('updatePlugin', () => {
  it('reinstalls from the recorded local source path', async () => {
    const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-plugin-update-'))
    fs.writeFileSync(path.join(sourceDir, 'plugin.json'), '{"name":"demo"}')
    getPluginRecord.mockResolvedValueOnce({
      name: 'demo',
      version: '1.0.0',
      source: 'local',
      sourcePath: sourceDir
    })
    installPluginBundle.mockResolvedValueOnce({ success: true, name: 'demo', version: '1.1.0' })
    try {
      const result: any = await updatePlugin('demo')
      expect(result.success).toBe(true)
      expect(installPluginBundle).toHaveBeenCalledWith(sourceDir, { source: 'local', overwrite: true })
    } finally {
      fs.rmSync(sourceDir, { recursive: true, force: true })
    }
  })

  it('reinstalls GitHub sources from the HEAD archive', async () => {
    getPluginRecord.mockResolvedValueOnce({
      name: 'demo',
      version: '1.0.0',
      source: 'github:owner/repo',
      sourcePath: ''
    })
    const archive = buildTarGz({ 'repo-main/plugin.json': '{"name":"demo","version":"1.0.0"}' })
    netFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: { get: () => null },
      arrayBuffer: async () => archive
    })
    installPluginBundle.mockResolvedValueOnce({ success: true, name: 'demo', version: '1.0.0' })

    const result: any = await updatePlugin('demo')
    expect(result).toMatchObject({ success: true, reinstalled: true, previousVersion: '1.0.0' })
    expect(netFetch).toHaveBeenCalledWith('https://github.com/owner/repo/archive/HEAD.tar.gz', expect.anything())
    expect(installPluginBundle).toHaveBeenCalledWith(expect.any(String), {
      source: 'github:owner/repo',
      overwrite: true
    })
  })
})
