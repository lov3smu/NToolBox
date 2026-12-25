import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dataDir = ''

vi.mock('../../utils/path', () => ({
  getDataDir: () => dataDir
}))

let approval
let approvalFile = ''

beforeEach(async () => {
  vi.resetModules()
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-skill-approval-'))
  approval = await import('./skillApproval')
  approvalFile = path.join(dataDir, 'skill-approvals.json')
})

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true })
})

function createSkill(content = 'console.log(1)') {
  const handlerPath = path.join(dataDir, 'handler.js')
  fs.writeFileSync(handlerPath, content)
  return { name: 'custom-skill', type: 'custom', handlerPath }
}

describe('skill handler approvals', () => {
  it('always approves builtin skills without a handler hash', () => {
    expect(approval.getSkillApprovalStatus({ name: 'builtin', type: 'builtin', handlerPath: '/missing' })).toEqual({
      required: false,
      approved: true,
      hash: ''
    })
  })

  it('requires approval until the current handler hash is approved', async () => {
    const skill = createSkill()
    const initial = approval.getSkillApprovalStatus(skill)
    expect(initial.required).toBe(true)
    expect(initial.approved).toBe(false)
    expect(initial.hash).toMatch(/^[a-f0-9]{64}$/)

    expect(await approval.approveSkillHandler(skill.name, initial.hash)).toBe(true)
    expect(approval.getSkillApprovalStatus(skill)).toEqual({
      required: true,
      approved: true,
      hash: initial.hash
    })
    expect(JSON.parse(fs.readFileSync(approvalFile, 'utf8'))[skill.name].hash).toBe(initial.hash)
  })

  it('invalidates approval when the handler content changes', async () => {
    const skill = createSkill('v1')
    const first = approval.getSkillApprovalStatus(skill)
    await approval.approveSkillHandler(skill.name, first.hash)
    expect(approval.getSkillApprovalStatus(skill).approved).toBe(true)

    fs.writeFileSync(skill.handlerPath, 'v2')
    const changed = approval.getSkillApprovalStatus(skill)
    expect(changed.approved).toBe(false)
    expect(changed.hash).not.toBe(first.hash)
  })

  it('revokes approvals and rejects empty inputs', async () => {
    const skill = createSkill()
    const { hash } = approval.getSkillApprovalStatus(skill)
    expect(await approval.approveSkillHandler('', hash)).toBe(false)
    expect(await approval.approveSkillHandler(skill.name, '')).toBe(false)
    expect(await approval.revokeSkillApproval('missing')).toBe(false)

    await approval.approveSkillHandler(skill.name, hash)
    expect(await approval.revokeSkillApproval(skill.name)).toBe(true)
    expect(approval.getSkillApprovalStatus(skill).approved).toBe(false)
  })

  it('marks a skill without a readable handler as unapproved', () => {
    const status = approval.getSkillApprovalStatus({
      name: 'x',
      type: 'custom',
      handlerPath: path.join(dataDir, 'nope.js')
    })
    expect(status).toEqual({ required: true, approved: false, hash: '' })
  })
})
