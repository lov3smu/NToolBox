import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeImageHostSettings } from '../../../shared/imageHosts'

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  saveConfig: vi.fn(),
  isImagePathGranted: vi.fn(),
  emitAutomationEvent: vi.fn(),
  listImageUploads: vi.fn(),
  addImageUploads: vi.fn(),
  clearImageUploads: vi.fn(),
  importImageUploads: vi.fn(),
  pruneImageUploads: vi.fn(),
  removeImageUpload: vi.fn(),
  uploadToProvider: vi.fn(),
  testProvider: vi.fn(),
  notify: vi.fn()
}))

vi.mock('../config', () => ({
  getConfig: mocks.getConfig,
  saveConfig: mocks.saveConfig
}))

vi.mock('../../utils/index', () => ({
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
}))

vi.mock('../imageAccess', () => ({
  isImagePathGranted: mocks.isImagePathGranted
}))

vi.mock('../automation/index', () => ({
  emitAutomationEvent: mocks.emitAutomationEvent
}))

vi.mock('../sqlite/imageRepository', () => ({
  IMAGE_HISTORY_PAGE_SIZE: 50,
  listImageUploads: mocks.listImageUploads,
  addImageUploads: mocks.addImageUploads,
  clearImageUploads: mocks.clearImageUploads,
  importImageUploads: mocks.importImageUploads,
  pruneImageUploads: mocks.pruneImageUploads,
  removeImageUpload: mocks.removeImageUpload
}))

vi.mock('./providers', () => ({
  uploadToProvider: mocks.uploadToProvider,
  testProvider: mocks.testProvider
}))

vi.mock('../notifications', () => ({ notify: mocks.notify }))

vi.mock('../i18n', () => ({
  t: (key: string) => key,
  getLocale: () => 'zh-CN'
}))

let tempDir = ''
let imageHost

function settings(overrides: any = {}) {
  return normalizeImageHostSettings({
    active: 'smms',
    historyLimit: 100,
    maxFileMb: 1,
    providers: { smms: { token: 'secret-token' } },
    ...overrides
  })
}

function writeImage(name = 'a.png', bytes = 4) {
  const filePath = path.join(tempDir, name)
  fs.writeFileSync(filePath, Buffer.alloc(bytes, 1))
  return filePath
}

beforeEach(async () => {
  vi.clearAllMocks()
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-image-host-'))
  imageHost = await import('./index')
  mocks.getConfig.mockReturnValue({ image_hosting: settings(), sql_generator: { base_path: tempDir } })
  mocks.saveConfig.mockResolvedValue(true)
  mocks.isImagePathGranted.mockReturnValue(false)
  mocks.listImageUploads.mockResolvedValue({ items: [], total: 0 })
  mocks.addImageUploads.mockResolvedValue(1)
  mocks.importImageUploads.mockResolvedValue(0)
  mocks.uploadToProvider.mockImplementation(async ({ file }) => ({
    url: `https://img.example/${encodeURIComponent(file.name)}`,
    key: `images/${file.name}`
  }))
})

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('image host upload chain', () => {
  it('rejects empty, missing-config and unauthorized uploads before calling providers', async () => {
    expect((await imageHost.uploadImagePaths([])).success).toBe(false)

    const missingConfig = settings({ providers: { smms: { token: '' } } })
    mocks.getConfig.mockReturnValueOnce({ image_hosting: missingConfig, sql_generator: { base_path: tempDir } })
    const missing = await imageHost.uploadImagePaths([path.join(tempDir, 'a.png')])
    expect(missing.success).toBe(false)
    expect(missing.error).toBe('请先完善 {name} 配置：{fields}')

    mocks.isImagePathGranted.mockReturnValue(false)
    mocks.getConfig.mockReturnValue({
      image_hosting: settings(),
      sql_generator: { base_path: path.join(tempDir, 'other') }
    })
    const denied = await imageHost.uploadImagePaths([writeImage('denied.png')])
    expect(denied.success).toBe(false)
    expect(denied.results[0].error).toBe('无权访问该图片')
    expect(mocks.uploadToProvider).not.toHaveBeenCalled()
  })

  it('uploads allowed files, records history and reports partial failures', async () => {
    const first = writeImage('first.png')
    mocks.uploadToProvider.mockImplementation(async ({ file }) => {
      if (file.name === 'bad.png') throw new Error('provider down')
      return { url: `https://img.example/${file.name}`, key: `2026/${file.name}` }
    })
    const second = writeImage('bad.png')
    const third = writeImage('third.jpg')

    const result = await imageHost.uploadImagePaths([first, second, third, first])
    expect(result.success).toBe(true)
    expect(result.results).toHaveLength(3)
    expect(result.results.map((item) => item.success)).toEqual([true, false, true])
    expect(result.results[1].error).toBe('provider down')
    expect(result.results[0].url).toBe('https://img.example/first.png')
    expect(mocks.addImageUploads).toHaveBeenCalledTimes(1)
    const records = mocks.addImageUploads.mock.calls[0][0]
    expect(records).toHaveLength(2)
    expect(records.map((record) => record.url)).toEqual([
      'https://img.example/first.png',
      'https://img.example/third.jpg'
    ])
    expect(mocks.emitAutomationEvent).toHaveBeenCalledTimes(2)
    expect(mocks.notify).toHaveBeenCalledWith('upload_done', expect.objectContaining({ title: '图床上传部分失败' }))
  })

  it('filters disallowed extensions and enforces the configured size limit', async () => {
    mocks.isImagePathGranted.mockReturnValue(true)
    const textFile = path.join(tempDir, 'note.txt')
    fs.writeFileSync(textFile, 'hello')
    const big = writeImage('big.png', 1024 * 1024 + 1)
    const result = await imageHost.uploadImagePaths([textFile, path.join(tempDir, 'missing.png'), big])
    expect(result.success).toBe(false)
    expect(result.results.map((item) => item.error)).toEqual([
      '不支持的图片格式',
      "ENOENT: no such file or directory, stat '" + path.join(tempDir, 'missing.png') + "'",
      '图片超过 {size}MB，暂不支持上传'
    ])
    expect(mocks.uploadToProvider).not.toHaveBeenCalled()
  })

  it('validates clipboard image buffers before upload', async () => {
    expect(
      (await imageHost.uploadImageBuffer({ buffer: Buffer.alloc(0), name: 'a.png', mime: 'image/png' })).error
    ).toBe('剪贴板中没有图片')
    const big = await imageHost.uploadImageBuffer({ buffer: Buffer.alloc(1024 * 1024 + 1), name: 'a.png' })
    expect(big.error).toBe('图片超过 {size}MB，暂不支持上传')
    const badType = await imageHost.uploadImageBuffer({ buffer: Buffer.from([1]), name: 'a.txt', mime: 'text/plain' })
    expect(badType.error).toBe('不支持的图片格式')

    mocks.isImagePathGranted.mockReturnValue(false)
    mocks.getConfig.mockReturnValue({ image_hosting: settings(), sql_generator: { base_path: '' } })
    const uploaded = await imageHost.uploadImageBuffer({
      buffer: Buffer.from([1, 2]),
      name: 'clip.png',
      mime: 'image/png'
    })
    expect(uploaded.success).toBe(true)
    expect(uploaded.results[0]).toMatchObject({ success: true, name: 'clip.png', url: 'https://img.example/clip.png' })
    expect(mocks.addImageUploads).toHaveBeenCalledTimes(1)
    expect(mocks.notify).toHaveBeenCalledWith('upload_done', { title: '上传完成', body: '图片已上传到图床' })
  })

  it('returns an error when provider upload throws for a clipboard image', async () => {
    mocks.uploadToProvider.mockRejectedValueOnce(new Error('network'))
    const result = await imageHost.uploadImageBuffer({ buffer: Buffer.from([1]), name: 'clip.png', mime: 'image/png' })
    expect(result.success).toBe(false)
    expect(result.error).toBe('network')
    expect(result.results[0]).toMatchObject({ success: false, name: 'clip.png', error: 'network' })
    expect(mocks.addImageUploads).not.toHaveBeenCalled()
  })
})
