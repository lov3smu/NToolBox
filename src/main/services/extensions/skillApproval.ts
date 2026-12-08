import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { getDataDir } from '../../utils/path'
import { writeFileAtomic } from '../../utils/atomicFile'

const APPROVALS_FILE = 'skill-approvals.json'

function getApprovalsPath() {
  return path.join(getDataDir(), APPROVALS_FILE)
}

function readApprovals() {
  try {
    const parsed = JSON.parse(fs.readFileSync(getApprovalsPath(), 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function writeApprovals(approvals) {
  await fs.promises.mkdir(getDataDir(), { recursive: true })
  await writeFileAtomic(getApprovalsPath(), JSON.stringify(approvals, null, 2), 'utf8')
}

export function getSkillHandlerHash(skill) {
  if (!skill?.handlerPath) return ''
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(skill.handlerPath)).digest('hex')
  } catch {
    return ''
  }
}

export function getSkillApprovalStatus(skill) {
  if (!skill?.handlerPath || skill.type === 'builtin') return { required: false, approved: true, hash: '' }
  const hash = getSkillHandlerHash(skill)
  const entry = readApprovals()[skill.name]
  return { required: true, approved: Boolean(hash) && entry?.hash === hash, hash }
}

export async function approveSkillHandler(name, hash) {
  if (!name || !hash) return false
  const approvals = readApprovals()
  approvals[name] = { hash, approvedAt: new Date().toISOString() }
  await writeApprovals(approvals)
  return true
}

export async function revokeSkillApproval(name) {
  const approvals = readApprovals()
  if (!(name in approvals)) return false
  delete approvals[name]
  await writeApprovals(approvals)
  return true
}
