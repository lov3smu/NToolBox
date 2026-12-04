import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  userDataDir: '',
  text: '',
  formats: [],
  clipboard: {
    readText: () => fake.text,
    availableFormats: () => fake.formats,
    readBuffer: () => Buffer.alloc(0),
    readImage: () => ({ isEmpty: () => true }),
    writeText: () => {},
    writeImage: () => {}
  }
}))

const fakeImage = {
  isEmpty: () => false,
  toDataURL: () => 'data:image/png;base64,AAAA',
  toPNG: () => Buffer.from('fake-png-output'),
  getSize: () => ({ width: 100, height: 50 }),
  resize: () => fakeImage
}

vi.mock('electron', () => ({
  app: { getPath: () => fake.userDataDir },
  clipboard: fake.clipboard,
  nativeImage: {
    createFromBuffer: () => fakeImage,
    createFromDataURL: () => fakeImage,
    createFromPath: () => fakeImage
  },
  BrowserWindow: { getAllWindows: () => [] }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { info: () => {}, warn: () => {}, error: () => {} }
}))

let service
let tempDir
let imagePath

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-clipboard-'))
  imagePath = path.join(tempDir, 'copied-image.png')
  fs.writeFileSync(imagePath, Buffer.from('fake-png-bytes'))
  fake.userDataDir = tempDir
  fake.text = imagePath

  service = await import('../src/main/services/clipboard.js')
  await service.initClipboardHistory()
})

afterAll(() => {
  service?.stopClipboardHistory()
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('clipboard polling', () => {
  it('records the referenced image file alongside the copied path text', async () => {
    await vi.waitFor(
      () => {
        const { entries } = service.getClipboardState()
        expect(entries.some((entry) => entry.type === 'image')).toBe(true)
      },
      { timeout: 3000, interval: 100 }
    )

    const { entries } = service.getClipboardState()
    expect(entries.some((entry) => entry.type === 'text' && entry.text === imagePath)).toBe(true)
    const image = entries.find((entry) => entry.type === 'image')
    expect(image.image).toBeUndefined()
    expect(image.imagePath.startsWith(path.join(tempDir, 'clipboard-images'))).toBe(true)
    expect(image.thumbnail).toBe('data:image/png;base64,AAAA')
    expect(image.imageBytes).toBe(Buffer.from('fake-png-output').length)
    expect(fs.readFileSync(image.imagePath, 'utf8')).toBe('fake-png-output')
  })
})
