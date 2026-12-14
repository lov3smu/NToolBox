<template>
  <PageLayout tool-path="/git">
    <template #actions>
      <AppButton size="sm" :disabled="loading || !repoPath.trim()" @click="openRepo()">
        <AppIcon name="refresh" />
        {{ loading ? t('加载中...') : t('刷新') }}
      </AppButton>
    </template>

    <div class="page-body git-page">
      <section class="panel git-topbar">
        <div class="panel-body git-topbar-body">
          <div class="git-repo-field">
            <span class="field-label">{{ t('仓库目录') }}</span>
            <div class="git-repo-row">
              <AppInput v-model="repoPath" :placeholder="t('输入或选择 Git 仓库目录')" spellcheck="false" mono />
              <AppButton size="sm" :disabled="loading" @click="pickRepoDirectory">
                <AppIcon name="folder" />
                {{ t('选择目录') }}
              </AppButton>
              <AppButton variant="primary" size="sm" :disabled="loading || !repoPath.trim()" @click="openRepo()">
                <AppIcon name="branch" />
                {{ t('打开仓库') }}
              </AppButton>
            </div>
          </div>
          <div v-if="status" class="git-summary">
            <span class="git-branch-chip">
              <AppIcon name="branch" />
              {{ status.detached ? t('游离 HEAD') : status.current }}
            </span>
            <span class="git-summary-meta">
              {{ t('暂存 {p0}', { p0: stagedCount }) }}
              ·
              {{ t('未暂存 {p0}', { p0: unstagedCount }) }}
              ·
              {{ t('未跟踪 {p0}', { p0: untrackedCount }) }}
            </span>
            <span v-if="repoRoot && repoRoot !== repoPath.trim()" class="git-summary-path" :title="repoRoot">
              {{ repoRoot }}
            </span>
          </div>
        </div>
      </section>

      <div v-if="errorText" class="git-error">{{ errorText }}</div>

      <div v-if="!status" class="panel git-empty-pane">
        <EmptyState
          icon="branch"
          :title="t('选择一个 Git 仓库开始')"
          :description="t('可查看状态与差异、暂存与提交改动、管理分支和浏览提交历史。')"
        >
          <template #actions>
            <AppButton :disabled="loading" @click="pickRepoDirectory">{{ t('选择仓库目录') }}</AppButton>
          </template>
        </EmptyState>
      </div>

      <div v-else class="git-grid">
        <div class="git-side">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('改动文件') }}</span>
              <span class="panel-hint">{{ status.files.length }}</span>
              <div class="git-panel-actions">
                <AppButton size="sm" :disabled="!stagedCount" @click="askUnstageAll">
                  {{ t('取消暂存全部') }}
                </AppButton>
                <AppButton size="sm" :disabled="!unstagedCount && !untrackedCount" @click="askStageAll">
                  {{ t('暂存全部') }}
                </AppButton>
              </div>
            </div>
            <div class="panel-body git-files">
              <div v-if="!status.files.length" class="git-empty">
                {{ t('工作区干净，没有待处理的改动') }}
              </div>
              <div
                v-for="file in status.files"
                :key="file.path"
                class="git-file"
                :class="{ active: selectedFile === file.path && !selectedCommitDetail }"
              >
                <button type="button" class="git-file-main" @click="selectFile(file)">
                  <span class="git-file-code" :title="file.code">{{ file.code }}</span>
                  <span class="git-file-path" :title="file.path">{{ file.path }}</span>
                </button>
                <div class="git-file-actions">
                  <AppButton v-if="canStage(file)" size="sm" @click="askStageFile(file)">
                    {{ t('暂存') }}
                  </AppButton>
                  <AppButton v-if="canUnstage(file)" size="sm" @click="askUnstageFile(file)">
                    {{ t('取消暂存') }}
                  </AppButton>
                </div>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('分支') }}</span>
              <span class="panel-hint">{{ branches.length }}</span>
            </div>
            <div class="panel-body git-branches">
              <div v-if="branchError" class="git-inline-warn">{{ branchError }}</div>
              <div v-if="!branches.length" class="git-empty">{{ t('暂无本地分支') }}</div>
              <div v-for="branch in branches" :key="branch.name" class="git-branch-row">
                <span class="git-branch-name" :title="branch.name">
                  <AppIcon v-if="branch.current" name="check" :size="12" />
                  {{ branch.name }}
                </span>
                <span v-if="branch.current" class="git-chip">{{ t('当前') }}</span>
                <AppButton v-else size="sm" @click="askCheckout(branch)">{{ t('切换') }}</AppButton>
              </div>
              <div class="git-branch-create">
                <AppInput v-model="branchName" :placeholder="t('新分支名称')" spellcheck="false" mono />
                <AppButton size="sm" :disabled="!branchName.trim()" @click="askCreateBranch">
                  {{ t('新建分支') }}
                </AppButton>
              </div>
              <div class="git-hint">{{ t('切换分支要求工作区干净；新建分支会同时切换过去。') }}</div>
            </div>
          </section>
        </div>

        <div class="git-main">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">
                {{ selectedCommitDetail ? t('提交详情') : selectedFile ? t('文件差异') : t('改动差异') }}
              </span>
              <span v-if="selectedFile && !selectedCommitDetail" class="panel-hint" :title="selectedFile">
                {{ selectedFile }}
              </span>
              <div class="git-panel-actions">
                <template v-if="!selectedCommitDetail">
                  <label class="git-staged-toggle">
                    <AppSwitch :model-value="diffStaged" @update:model-value="toggleDiffStaged" />
                    {{ t('查看暂存区差异') }}
                  </label>
                  <AppButton size="sm" :disabled="loadingDiff" @click="loadDiff">
                    <AppIcon name="refresh" />
                    {{ t('刷新差异') }}
                  </AppButton>
                </template>
                <AppButton v-else size="sm" @click="closeCommitDetail">{{ t('返回工作区') }}</AppButton>
              </div>
            </div>
            <div class="panel-body git-diff-body">
              <template v-if="selectedCommitDetail">
                <div class="git-commit-detail-head">
                  <span class="git-commit-hash">{{ selectedCommitDetail.commit.shortHash }}</span>
                  <span class="git-commit-subject">{{ selectedCommitDetail.commit.subject }}</span>
                  <span class="git-run-meta">
                    {{ selectedCommitDetail.commit.author }} ·
                    {{ formatTime(selectedCommitDetail.commit.timestamp) }}
                  </span>
                </div>
                <pre v-if="selectedCommitDetail.commit.body" class="git-commit-body">{{
                  selectedCommitDetail.commit.body
                }}</pre>
                <div v-if="diffLoadingText" class="git-empty">{{ diffLoadingText }}</div>
                <pre v-else-if="commitDiffText" class="git-diff">{{ commitDiffText }}</pre>
                <div v-else class="git-empty">{{ t('该提交没有差异内容') }}</div>
                <div v-if="selectedCommitDetail.truncated" class="git-hint">{{ t('差异过长，已截断显示') }}</div>
              </template>
              <template v-else>
                <div v-if="diffError" class="git-error">{{ diffError }}</div>
                <div v-else-if="loadingDiff && !diffText" class="git-empty">{{ t('正在加载差异...') }}</div>
                <div v-else-if="!diffText" class="git-empty">
                  {{ selectedFile ? t('该文件没有差异内容') : t('当前没有差异内容') }}
                </div>
                <pre v-if="diffText" class="git-diff">{{ diffText }}</pre>
                <div v-if="diffTruncated" class="git-hint">{{ t('差异过长，已截断显示') }}</div>
              </template>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('提交改动') }}</span>
              <span class="panel-hint">{{ t('已暂存 {p0} 个文件', { p0: stagedCount }) }}</span>
            </div>
            <div class="panel-body git-commit-form">
              <label class="git-field">
                <span class="field-label">{{ t('提交信息') }}</span>
                <AppTextarea
                  v-model="commitMessage"
                  class="git-textarea"
                  :placeholder="t('填写提交信息，或使用 AI 根据暂存区差异生成')"
                  spellcheck="false"
                />
              </label>
              <div class="git-ai-row">
                <label class="git-field git-ai-style">
                  <span class="field-label">{{ t('AI 风格') }}</span>
                  <AppSelect v-model="aiStyle" :options="styleOptions" />
                </label>
                <label class="git-field git-ai-scope">
                  <span class="field-label">{{ t('作用域（可选）') }}</span>
                  <AppInput v-model="aiScope" placeholder="ui / api / docs" spellcheck="false" />
                </label>
                <AppButton size="sm" :disabled="generating || !stagedCount" @click="generateMessage">
                  <AppIcon name="sparkles" />
                  {{ generating ? t('生成中...') : t('AI 生成提交信息') }}
                </AppButton>
              </div>
              <div class="git-hint">
                {{ t('提交只会包含已暂存的改动；写操作执行前都会弹出确认。') }}
              </div>
              <div class="git-form-actions">
                <AppButton :disabled="!commitMessage.trim()" @click="commitMessage = ''">
                  {{ t('清空信息') }}
                </AppButton>
                <AppButton variant="primary" :disabled="!canCommit" @click="askCommit">
                  <AppIcon name="check" />
                  {{ t('提交暂存改动') }}
                </AppButton>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('提交历史') }}</span>
              <span class="panel-hint">{{ commits.length }}</span>
            </div>
            <div class="panel-body git-history">
              <div v-if="!commits.length" class="git-empty">{{ t('暂无提交记录') }}</div>
              <button
                v-for="commit in commits"
                :key="commit.hash"
                type="button"
                class="git-commit-row"
                :class="{ active: selectedCommitDetail?.commit?.hash === commit.hash }"
                @click="loadCommitDetail(commit)"
              >
                <span class="git-commit-hash">{{ commit.shortHash }}</span>
                <span class="git-commit-subject">{{ commit.subject }}</span>
                <span v-if="commit.refs?.length" class="git-commit-refs">{{ commit.refs.join(', ') }}</span>
                <span class="git-run-meta">{{ commit.author }} · {{ formatTime(commit.timestamp) }}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>

    <MessageDialog
      :visible="confirmVisible"
      type="confirm"
      :title="confirmTitle"
      :message="confirmMessage"
      @confirm="runConfirm"
      @cancel="cancelConfirm"
      @close="cancelConfirm"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'GitWorkbench' })
import { computed, ref } from 'vue'
import {
  PageLayout,
  MessageDialog,
  AppButton,
  AppIcon,
  AppInput,
  AppSelect,
  AppSwitch,
  AppTextarea,
  EmptyState
} from '@/components'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import {
  gitBranches,
  gitCheckoutBranch,
  gitCommit,
  gitCommitShow,
  gitCreateBranch,
  gitDiff,
  gitGenerateMessage,
  gitLog,
  gitStage,
  gitStatus,
  gitUnstage,
  selectDirectory
} from '@/ipc'

const { showSuccess, showWarning } = useToast()

const styleOptions = [
  { value: 'conventional', label: t('Conventional（type(scope): subject）') },
  { value: 'simple', label: t('Simple（一句话概括）') }
]

const repoPath = ref('')
const repoRoot = ref('')
const status = ref<any>(null)
const branches = ref<any[]>([])
const branchError = ref('')
const commits = ref<any[]>([])
const selectedFile = ref('')
const diffStaged = ref(false)
const diffText = ref('')
const diffTruncated = ref(false)
const diffError = ref('')
const commitDetail = ref<any>(null)
const loading = ref(false)
const loadingDiff = ref(false)
const loadingCommitDetail = ref(false)
const generating = ref(false)
const committing = ref(false)
const errorText = ref('')
const commitMessage = ref('')
const aiStyle = ref('conventional')
const aiScope = ref('')
const branchName = ref('')
const confirmVisible = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
let pendingAction: (() => Promise<void>) | null = null

const stagedCount = computed(() => (status.value?.files || []).filter((file: any) => file.staged).length)
const unstagedCount = computed(
  () => (status.value?.files || []).filter((file: any) => !file.untracked && file.workingTree !== ' ').length
)
const untrackedCount = computed(() => (status.value?.files || []).filter((file: any) => file.untracked).length)
const selectedCommitDetail = computed(() => commitDetail.value)
const diffLoadingText = computed(() => (loadingCommitDetail.value ? t('正在加载提交差异...') : ''))
const commitDiffText = computed(() => commitDetail.value?.diff || '')
const canCommit = computed(() => Boolean(stagedCount.value) && Boolean(commitMessage.value.trim()) && !committing.value)

function currentRepoPath() {
  return repoRoot.value || repoPath.value.trim()
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function canStage(file) {
  return Boolean(file?.untracked) || file?.workingTree !== ' '
}

function canUnstage(file) {
  return Boolean(file?.staged)
}

function askConfirm(title, message, action) {
  confirmTitle.value = title
  confirmMessage.value = message
  pendingAction = action
  confirmVisible.value = true
}

function cancelConfirm() {
  confirmVisible.value = false
  pendingAction = null
}

async function runConfirm() {
  const action = pendingAction
  confirmVisible.value = false
  pendingAction = null
  if (action) await action()
}

async function loadDiff() {
  if (!status.value) return
  const target = currentRepoPath()
  if (!target) return
  loadingDiff.value = true
  diffError.value = ''
  const payload: any = { path: target, staged: diffStaged.value }
  if (selectedFile.value) payload.file = selectedFile.value
  const result = await gitDiff(payload)
  loadingDiff.value = false
  if (!result?.success) {
    diffText.value = ''
    diffTruncated.value = false
    diffError.value = result?.error || t('加载差异失败')
    return
  }
  diffText.value = result.diff || ''
  diffTruncated.value = Boolean(result.truncated)
}

async function refreshRepo(options: any = {}) {
  const target = currentRepoPath()
  if (!target) return false
  loading.value = true
  errorText.value = ''
  const [statusResult, branchResult, logResult] = await Promise.all([
    gitStatus({ path: target }),
    gitBranches(target),
    gitLog({ path: target, limit: 30 })
  ])
  loading.value = false
  if (!statusResult?.success) {
    errorText.value = statusResult?.error || t('打开仓库失败')
    status.value = null
    branches.value = []
    commits.value = []
    branchError.value = ''
    diffText.value = ''
    commitDetail.value = null
    return false
  }
  repoRoot.value = statusResult.path || target
  status.value = statusResult
  branchError.value = branchResult?.success ? '' : branchResult?.error || t('读取分支失败')
  branches.value = branchResult?.success && Array.isArray(branchResult.branches) ? branchResult.branches : []
  commits.value = logResult?.success && Array.isArray(logResult.commits) ? logResult.commits : []
  if (!options.keepSelection) {
    selectedFile.value = ''
    diffStaged.value = false
    commitDetail.value = null
  } else {
    if (selectedFile.value) {
      const selected = statusResult.files.find((file: any) => file.path === selectedFile.value)
      if (!selected) {
        selectedFile.value = ''
        diffStaged.value = false
      } else if (selected.untracked) {
        diffStaged.value = false
      } else if (selected.staged && selected.workingTree === ' ') {
        diffStaged.value = true
      } else if (!selected.staged && selected.workingTree !== ' ') {
        diffStaged.value = false
      }
    }
    if (commitDetail.value) {
      const exists = commits.value.some((commit: any) => commit.hash === commitDetail.value.commit?.hash)
      if (!exists) commitDetail.value = null
    }
  }
  await loadDiff()
  return true
}

async function openRepo(preserve = false) {
  const target = repoPath.value.trim()
  if (!target) {
    showWarning(t('请先选择 Git 仓库目录'))
    return
  }
  if (loading.value) return
  const sameRepo = preserve || (repoRoot.value && target === repoRoot.value)
  await refreshRepo({ keepSelection: Boolean(sameRepo) && Boolean(status.value) })
}

async function pickRepoDirectory() {
  const directory = await selectDirectory()
  if (!directory) return
  repoPath.value = directory
  await openRepo(false)
}

function toggleDiffStaged(value) {
  diffStaged.value = Boolean(value)
  if (selectedCommitDetail.value) return
  loadDiff()
}

function selectFile(file) {
  commitDetail.value = null
  selectedFile.value = file.path
  if (file.untracked) {
    diffStaged.value = false
  } else if (file.staged && file.workingTree === ' ') {
    diffStaged.value = true
  } else {
    diffStaged.value = false
  }
  loadDiff()
}

function askStageFile(file) {
  askConfirm(t('暂存文件'), t('确认暂存「{p0}」？', { p0: file.path }), async () => {
    const result = await gitStage({ path: currentRepoPath(), files: [file.path] })
    if (!result?.success) {
      showWarning(result?.error || t('暂存文件失败'))
      return
    }
    await refreshRepo({ keepSelection: true })
    showSuccess(t('已暂存 {p0}', { p0: file.path }))
  })
}

function askUnstageFile(file) {
  askConfirm(t('取消暂存文件'), t('确认取消暂存「{p0}」？', { p0: file.path }), async () => {
    const result = await gitUnstage({ path: currentRepoPath(), files: [file.path] })
    if (!result?.success) {
      showWarning(result?.error || t('取消暂存失败'))
      return
    }
    await refreshRepo({ keepSelection: true })
    showSuccess(t('已取消暂存 {p0}', { p0: file.path }))
  })
}

function askStageAll() {
  askConfirm(t('暂存全部改动'), t('将暂存工作区中的全部改动（包括未跟踪文件），是否继续？'), async () => {
    const result = await gitStage({ path: currentRepoPath(), all: true })
    if (!result?.success) {
      showWarning(result?.error || t('暂存全部改动失败'))
      return
    }
    await refreshRepo({ keepSelection: true })
    showSuccess(t('已暂存全部改动'))
  })
}

function askUnstageAll() {
  askConfirm(t('取消暂存全部改动'), t('将取消暂存所有已暂存的改动，是否继续？'), async () => {
    const result = await gitUnstage({ path: currentRepoPath(), all: true })
    if (!result?.success) {
      showWarning(result?.error || t('取消暂存全部改动失败'))
      return
    }
    await refreshRepo({ keepSelection: true })
    showSuccess(t('已取消暂存全部改动'))
  })
}

async function generateMessage() {
  if (generating.value) return
  if (!stagedCount.value) {
    showWarning(t('请先暂存要提交的改动'))
    return
  }
  generating.value = true
  const result = await gitGenerateMessage({
    path: currentRepoPath(),
    style: aiStyle.value,
    scope: aiScope.value.trim()
  })
  generating.value = false
  if (!result?.success) {
    showWarning(result?.error || t('生成提交信息失败'))
    return
  }
  commitMessage.value = result.message || ''
  showSuccess(t('已生成提交信息'))
}

function askCommit() {
  const message = commitMessage.value.trim()
  if (!message) {
    showWarning(t('请填写提交信息'))
    return
  }
  if (!stagedCount.value) {
    showWarning(t('暂存区没有可提交的改动'))
    return
  }
  const preview = message.length > 120 ? `${message.slice(0, 120)}…` : message
  askConfirm(t('提交暂存改动'), t('将提交暂存区的改动：{p0}', { p0: preview }), async () => {
    if (committing.value) return
    committing.value = true
    const result = await gitCommit({ path: currentRepoPath(), message })
    committing.value = false
    if (!result?.success) {
      showWarning(result?.error || t('提交失败'))
      return
    }
    commitMessage.value = ''
    await refreshRepo({ keepSelection: true })
    showSuccess(result.hash ? t('已提交 {p0}', { p0: result.hash }) : t('提交成功'))
  })
}

function askCreateBranch() {
  const name = branchName.value.trim()
  if (!name) {
    showWarning(t('请输入分支名称'))
    return
  }
  askConfirm(t('新建分支'), t('将创建并切换到分支「{p0}」，是否继续？', { p0: name }), async () => {
    const result = await gitCreateBranch({ path: currentRepoPath(), branch: name })
    if (!result?.success) {
      showWarning(result?.error || t('新建分支失败'))
      return
    }
    branchName.value = ''
    await refreshRepo({ keepSelection: true })
    showSuccess(t('已创建并切换到分支 {p0}', { p0: name }))
  })
}

function askCheckout(branch) {
  askConfirm(
    t('切换分支'),
    t('将切换到分支「{p0}」。工作区存在未提交改动时切换会失败。', { p0: branch.name }),
    async () => {
      const result = await gitCheckoutBranch({ path: currentRepoPath(), branch: branch.name })
      if (!result?.success) {
        showWarning(result?.error || t('切换分支失败'))
        return
      }
      await refreshRepo({ keepSelection: true })
      showSuccess(t('已切换到分支 {p0}', { p0: branch.name }))
    }
  )
}

async function loadCommitDetail(commit) {
  if (loadingCommitDetail.value) return
  loadingCommitDetail.value = true
  const result = await gitCommitShow({ path: currentRepoPath(), hash: commit.hash })
  loadingCommitDetail.value = false
  if (!result?.success) {
    showWarning(result?.error || t('加载提交详情失败'))
    return
  }
  commitDetail.value = {
    commit: result.commit,
    diff: result.diff || '',
    truncated: Boolean(result.truncated)
  }
}

function closeCommitDetail() {
  commitDetail.value = null
}
</script>

<style scoped lang="scss" src="./styles/git.scss"></style>
