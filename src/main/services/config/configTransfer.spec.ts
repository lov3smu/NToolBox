import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildConfigExport, CONFIG_IMPORT_ERROR_CODES, CONFIG_IMPORT_MAX_BYTES } from '../../../shared/configTransfer'

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  normalizeConfig: vi.fn((config) => config),
  saveConfig: vi.fn(),
  migrateConfig: vi.fn((config) => ({ config, changed: false, applied: [] }))
}))

vi.mock('../../utils', () => ({
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
}))

vi.mock('./config', () => ({
  getConfig: mocks.getConfig,
  normalizeConfig: mocks.normalizeConfig,
  saveConfig: mocks.saveConfig
}))

vi.mock('./configMigrations', () => ({
  migrateConfig: mocks.migrateConfig
}))

let tempDir = ''
let transfer

beforeEach(async () => {
  vi.clearAllMocks()
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-config-transfer-'))
  transfer = await import('./configTransfer')
  mocks.getConfig.mockReturnValue({ appearance: { theme: 'dark', language: 'zh-CN' } })
  mocks.saveConfig.mockResolvedValue(true)
})

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('config export/import files', () => {
  it('writes a config export file with timestamped default name', async () => {
    const name = transfer.defaultConfigExportFileName(new Date(2026, 0, 2, 3, 4, 5))
    expect(name).toBe('ntoolbox-config-20260102-030405.json')

    const target = path.join(tempDir, 'export.json')
    const result = await transfer.writeConfigExport(target)
    expect(result).toEqual({ success: true, filePath: target })
    const written = JSON.parse(fs.readFileSync(target, 'utf8'))
    expect(written.type).toBe('ntoolbox-config')
    expect(written.config).toEqual({ appearance: { theme: 'dark', language: 'zh-CN' } })
  })

  it('returns a failure result when the export path is not writable', async () => {
    const result = await transfer.writeConfigExport(path.join(tempDir, 'missing', 'export.json'))
    expect(result.success).toBe(false)
    expect(result.error).toBeTruthy()
  })

  it('reads a valid export, migrates and normalizes it', async () => {
    const target = path.join(tempDir, 'valid.json')
    fs.writeFileSync(target, JSON.stringify(buildConfigExport({ appearance: { theme: 'light' } })))
    mocks.migrateConfig.mockReturnValueOnce({
      config: { appearance: { theme: 'light' }, config_version: 2 },
      changed: true
    })

    const result = await transfer.readConfigImport(target)
    expect(result.success).toBe(true)
    expect(result.filePath).toBe(target)
    expect(mocks.migrateConfig).toHaveBeenCalledWith({ appearance: { theme: 'light' } })
    expect(mocks.normalizeConfig).toHaveBeenCalledWith({ appearance: { theme: 'light' }, config_version: 2 })
    expect(result.config).toEqual({ appearance: { theme: 'light' }, config_version: 2 })
    expect(result.summary).toBeTruthy()
  })

  it('rejects malformed, oversized, missing and directory inputs with stable codes', async () => {
    const missing = await transfer.readConfigImport(path.join(tempDir, 'missing.json'))
    expect(missing).toEqual({ success: false, code: CONFIG_IMPORT_ERROR_CODES.READ })

    const directory = await transfer.readConfigImport(tempDir)
    expect(directory).toEqual({ success: false, code: CONFIG_IMPORT_ERROR_CODES.READ })

    const malformed = path.join(tempDir, 'malformed.json')
    fs.writeFileSync(malformed, '{not json')
    expect(await transfer.readConfigImport(malformed)).toEqual({
      success: false,
      code: CONFIG_IMPORT_ERROR_CODES.FORMAT
    })

    const oversized = path.join(tempDir, 'oversized.json')
    fs.writeFileSync(oversized, 'x'.repeat(CONFIG_IMPORT_MAX_BYTES + 1))
    expect(await transfer.readConfigImport(oversized)).toEqual({ success: false, code: CONFIG_IMPORT_ERROR_CODES.SIZE })
  })

  it('applies only object configs through migrate, normalize and save', async () => {
    expect(await transfer.applyConfigImport(null)).toBe(false)
    expect(await transfer.applyConfigImport([])).toBe(false)
    expect(await transfer.applyConfigImport('config')).toBe(false)
    expect(mocks.saveConfig).not.toHaveBeenCalled()

    expect(await transfer.applyConfigImport({ appearance: { theme: 'light' } })).toBe(true)
    expect(mocks.migrateConfig).toHaveBeenCalledWith({ appearance: { theme: 'light' } })
    expect(mocks.normalizeConfig).toHaveBeenCalledWith({ appearance: { theme: 'light' } })
    expect(mocks.saveConfig).toHaveBeenCalledWith({ appearance: { theme: 'light' } })
  })
})
