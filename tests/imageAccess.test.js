import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { grantImagePath, grantImageRoot, isImagePathGranted, resetImageGrants } from '../src/main/services/imageAccess.js'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-image-access-'))
const allowedDir = path.join(tempRoot, 'allowed')
const otherDir = path.join(tempRoot, 'other')
fs.mkdirSync(allowedDir, { recursive: true })
fs.mkdirSync(otherDir, { recursive: true })

beforeEach(() => {
  resetImageGrants()
})

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

describe('图片访问授权', () => {
  it('只放行已授权目录内的图片', () => {
    expect(isImagePathGranted(path.join(allowedDir, 'a.png'))).toBe(false)
    grantImagePath(path.join(allowedDir, 'a.png'))

    expect(isImagePathGranted(path.join(allowedDir, 'a.png'))).toBe(true)
    expect(isImagePathGranted(path.join(allowedDir, 'b.png'))).toBe(true)
    expect(isImagePathGranted(path.join(otherDir, 'a.png'))).toBe(false)
    expect(isImagePathGranted(path.join(allowedDir, '..', 'other', 'a.png'))).toBe(false)
  })

  it('支持目录授权和重置', () => {
    grantImageRoot(allowedDir)
    expect(isImagePathGranted(path.join(allowedDir, 'nested', 'x.png'))).toBe(true)

    resetImageGrants()
    expect(isImagePathGranted(path.join(allowedDir, 'x.png'))).toBe(false)
  })
})
