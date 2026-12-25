import {
  checkoutGitBranchForWorkbench,
  commitGit,
  createGitBranchForWorkbench,
  generateGitCommitMessage,
  getGitDiff,
  getGitLog,
  getGitStatus,
  listGitBranchesForWorkbench,
  showGitCommit,
  stageGitFiles,
  unstageGitFiles
} from '../../../services/git'

function resolvePath(params: any, runtime: any) {
  const explicit = typeof params?.path === 'string' ? params.path.trim() : ''
  if (explicit) return explicit
  return typeof runtime?.workspacePath === 'string' ? runtime.workspacePath.trim() : ''
}

export default async function handler(params: any = {}, runtime: any = {}) {
  const action = String(params?.action || '').trim()
  const root = resolvePath(params, runtime)
  if (!root) return { success: false, error: '缺少仓库路径，请传入 path 或先绑定工作区' }
  try {
    if (action === 'status') {
      const result = await getGitStatus(root)
      if (!result.success) return result
      const content = [
        `分支：${result.current}${result.detached ? '（detached）' : ''}`,
        `暂存 ${result.stagedCount} · 未暂存 ${result.unstagedCount} · 未跟踪 ${result.untrackedCount}`
      ]
      for (const file of result.files.slice(0, 100)) content.push(`${file.code} ${file.path}`)
      return { success: true, content: content.join('\n'), metadata: { action, ...result } }
    }

    if (action === 'diff') {
      const result = await getGitDiff({
        path: root,
        file: params.file,
        staged: params.staged === true
      })
      if (!result.success) return result
      return {
        success: true,
        content: result.diff || '（没有差异）',
        metadata: { action, ...result }
      }
    }

    if (action === 'stage') {
      const result = await stageGitFiles({ path: root, files: params.files, all: params.all === true })
      if (!result.success) return result
      return {
        success: true,
        content: params.all ? '已暂存全部改动' : `已暂存：${(result.files || []).join(', ')}`,
        metadata: { action, ...result }
      }
    }

    if (action === 'unstage') {
      const result = await unstageGitFiles({ path: root, files: params.files, all: params.all === true })
      if (!result.success) return result
      return {
        success: true,
        content: params.all ? '已取消暂存全部改动' : '已取消暂存所选文件',
        metadata: { action, ...result }
      }
    }

    if (action === 'commit') {
      const result = await commitGit({ path: root, message: params.message })
      if (!result.success) return result
      return {
        success: true,
        content: `已提交 ${result.hash || ''}`.trim(),
        metadata: { action, ...result }
      }
    }

    if (action === 'branches') {
      const result = await listGitBranchesForWorkbench(root)
      if (!result.success) return result
      const content = result.branches.map((branch) => `${branch.current ? '* ' : '  '}${branch.name}`).join('\n')
      return { success: true, content: content || '没有本地分支', metadata: { action, ...result } }
    }

    if (action === 'create-branch') {
      const result = await createGitBranchForWorkbench(root, params.branch)
      if (!result.success) return result
      return { success: true, content: `已创建并切换到分支：${result.branch}`, metadata: { action, ...result } }
    }

    if (action === 'checkout') {
      const result = await checkoutGitBranchForWorkbench(root, params.branch)
      if (!result.success) return result
      return { success: true, content: `已切换到分支：${result.branch}`, metadata: { action, ...result } }
    }

    if (action === 'log') {
      const result = await getGitLog({ path: root, limit: params.limit })
      if (!result.success) return result
      const content = result.commits
        .map((commit) => `${commit.shortHash} ${commit.subject} — ${commit.author}`)
        .join('\n')
      return { success: true, content: content || '暂无提交记录', metadata: { action, ...result } }
    }

    if (action === 'show') {
      const result = await showGitCommit({ path: root, hash: params.hash })
      if (!result.success) return result
      const header = `${result.commit.shortHash} ${result.commit.subject} — ${result.commit.author}`
      return {
        success: true,
        content: [header, result.commit.body, result.diff].filter(Boolean).join('\n\n'),
        metadata: { action, ...result }
      }
    }

    if (action === 'generate-message') {
      const result = await generateGitCommitMessage({ path: root, style: params.style, scope: params.scope })
      if (!result.success) return result
      return { success: true, content: result.message, metadata: { action, ...result } }
    }

    return { success: false, error: `不支持的 action：${action}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
