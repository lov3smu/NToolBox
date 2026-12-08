import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'

const testUserData = path.join(os.tmpdir(), `ntoolbox-snapshots-${process.pid}`)

vi.mock('electron', () => ({
  app: { getPath: () => testUserData }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/utils/path', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getConfigDir: () => testUserData }
})

const { createSnapshotStore, restoreSnapshot } = await import('../src/main/services/agent/snapshots')
const { initCrypto } = await import('../src/main/utils/crypto')

function buildWorkspace(name) {
  const workspace = path.join(testUserData, name)
  fs.mkdirSync(workspace, { recursive: true })
  return workspace
}

beforeAll(async () => {
  fs.mkdirSync(testUserData, { recursive: true })
  await initCrypto()
})

afterAll(() => {
  fs.rmSync(testUserData, { recursive: true, force: true })
})

describe('agent snapshots', () => {
  it('restores overwritten files and removes newly created files', async () => {
    const workspace = buildWorkspace('ws-restore')
    const existing = path.join(workspace, 'keep.txt')
    const created = path.join(workspace, 'created.txt')
    fs.writeFileSync(existing, 'before')

    const store = createSnapshotStore('run-restore', { workspacePath: workspace })
    await store.record(existing)
    await store.record(created)

    fs.writeFileSync(existing, 'after')
    fs.writeFileSync(created, 'new file')

    const entries = store.entries()
    expect(entries).toHaveLength(2)
    expect(entries.find((entry) => entry.path === existing)?.existed).toBe(true)
    expect(entries.find((entry) => entry.path === created)?.existed).toBe(false)

    const result: any = await restoreSnapshot('run-restore')
    expect(result.success).toBe(true)
    expect(result.restored).toBe(2)
    expect(result.errors).toEqual([])
    expect(fs.readFileSync(existing, 'utf8')).toBe('before')
    expect(fs.existsSync(created)).toBe(false)
  })

  it('restores directory deletions from the backup', async () => {
    const workspace = buildWorkspace('ws-dir')
    const directory = path.join(workspace, 'logs')
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(path.join(directory, 'app.log'), 'line')
    fs.mkdirSync(path.join(directory, 'archive'))
    fs.writeFileSync(path.join(directory, 'archive', 'old.log'), 'old')

    const store = createSnapshotStore('run-dir', { workspacePath: workspace })
    await store.record(directory)
    fs.rmSync(directory, { recursive: true, force: true })

    const result: any = await restoreSnapshot('run-dir')
    expect(result.success).toBe(true)
    expect(fs.readFileSync(path.join(directory, 'app.log'), 'utf8')).toBe('line')
    expect(fs.readFileSync(path.join(directory, 'archive', 'old.log'), 'utf8')).toBe('old')
  })

  it('refuses to roll back when no snapshot exists', async () => {
    const result: any = await restoreSnapshot('missing-run')
    expect(result.success).toBe(false)
    expect(result.error).toContain('没有可撤销')
  })

  it('rejects tampered manifest paths outside the workspace', async () => {
    const workspace = buildWorkspace('ws-tamper')
    const inside = path.join(workspace, 'inside.txt')
    const outside = path.join(testUserData, 'outside.txt')
    fs.writeFileSync(inside, 'before')
    fs.writeFileSync(outside, 'keep-me')

    const store = createSnapshotStore('run-tamper', { workspacePath: workspace })
    await store.record(inside)

    const manifestPath = path.join(testUserData, 'agent', 'snapshots', 'run-tamper', 'manifest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    manifest.entries[0].path = outside
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))

    const result: any = await restoreSnapshot('run-tamper')
    expect(result.success).toBe(false)
    expect(result.error).toContain('签名校验失败')
    expect(fs.readFileSync(outside, 'utf8')).toBe('keep-me')
    expect(fs.readFileSync(inside, 'utf8')).toBe('before')
  })

  it('rejects legacy snapshots without a manifest signature', async () => {
    const workspace = buildWorkspace('ws-unsigned')
    const file = path.join(workspace, 'unsigned.txt')
    fs.writeFileSync(file, 'before')

    const store = createSnapshotStore('run-unsigned', { workspacePath: workspace })
    await store.record(file)

    const manifestPath = path.join(testUserData, 'agent', 'snapshots', 'run-unsigned', 'manifest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    delete manifest.signature
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))

    const result: any = await restoreSnapshot('run-unsigned')
    expect(result.success).toBe(false)
    expect(result.error).toContain('旧版快照缺少签名')
    expect(fs.readFileSync(file, 'utf8')).toBe('before')
  })

  it('rejects legacy snapshots without workspace information', async () => {
    const workspace = buildWorkspace('ws-legacy')
    const file = path.join(workspace, 'legacy.txt')
    fs.writeFileSync(file, 'before')

    const store = createSnapshotStore('run-legacy')
    await store.record(file)
    fs.writeFileSync(file, 'after')

    const result: any = await restoreSnapshot('run-legacy')
    expect(result.success).toBe(false)
    expect(result.error).toContain('缺少工作区信息')
    expect(fs.readFileSync(file, 'utf8')).toBe('after')
  })
})
