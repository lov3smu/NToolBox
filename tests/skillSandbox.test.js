import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const testRoot = path.join(os.tmpdir(), `ntoolbox-skill-sandbox-${process.pid}`)
const skillDir = path.join(testRoot, 'skills', 'sandbox-skill')

vi.mock('electron', () => ({
  app: { getPath: () => path.join(testRoot, 'profile') }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let runSkillInSandbox

beforeAll(async () => {
  fs.mkdirSync(skillDir, { recursive: true })
  fs.writeFileSync(path.join(skillDir, 'inside.txt'), 'inside-ok')
  fs.writeFileSync(path.join(testRoot, 'outside.txt'), 'outside-secret')

  const handlerSource = `
import fs from 'node:fs'
import { execSync } from 'node:child_process'

export default async (params) => {
  let outside = false
  try {
    fs.readFileSync(params.outsidePath)
    outside = true
  } catch {
    outside = false
  }
  let inside = false
  try {
    inside = fs.readFileSync(params.insidePath, 'utf8') === 'inside-ok'
  } catch {
    inside = false
  }
  let childProcess = false
  try {
    execSync('echo ntb-sandbox')
    childProcess = true
  } catch {
    childProcess = false
  }
  return { success: true, content: JSON.stringify({ outside, inside, childProcess }) }
}
`
  fs.writeFileSync(path.join(skillDir, 'handler.js'), handlerSource)
  fs.writeFileSync(
    path.join(skillDir, 'relative.js'),
    "import './helper.js'\nexport default async () => ({ success: true, content: 'relative' })\n"
  )
  fs.writeFileSync(path.join(skillDir, 'helper.js'), 'export const value = 1\n')
  fs.writeFileSync(
    path.join(skillDir, 'slow.js'),
    'export default async () => { while (true) {} }\n'
  )

  ;({ runSkillInSandbox } = await import('../src/main/services/extensions/skillSandbox.js'))
})

afterAll(() => {
  fs.rmSync(testRoot, { recursive: true, force: true })
})

function buildSkill(fileName) {
  return {
    name: 'sandbox-skill',
    version: '1.0.0',
    description: '沙箱测试技能',
    path: skillDir,
    handlerPath: path.join(skillDir, fileName)
  }
}

describe('skill sandbox', () => {
  it('允许读取技能目录，但禁止读取外部文件与启动子进程', async () => {
    const result = await runSkillInSandbox({
      skill: buildSkill('handler.js'),
      params: {
        outsidePath: path.join(testRoot, 'outside.txt'),
        insidePath: path.join(skillDir, 'inside.txt')
      },
      runtime: { config: {} },
      timeoutMs: 30000
    })

    expect(result.supported).toBe(true)
    expect(result.success).toBe(true)
    const payload = JSON.parse(result.result.content)
    expect(payload).toEqual({ outside: false, inside: true, childProcess: false })
  })

  it('包含相对导入的 handler 返回不支持以便回退内联', async () => {
    const result = await runSkillInSandbox({
      skill: buildSkill('relative.js'),
      params: {},
      runtime: { config: {} },
      timeoutMs: 30000
    })

    expect(result.supported).toBe(false)
    expect(result.reason).toBe('local-dependencies')
  })

  it('超时后终止子进程并返回错误', async () => {
    const result = await runSkillInSandbox({
      skill: buildSkill('slow.js'),
      params: {},
      runtime: { config: {} },
      timeoutMs: 300
    })

    expect(result.supported).toBe(true)
    expect(result.success).toBe(false)
    expect(result.error).toContain('超时')
  })
})
