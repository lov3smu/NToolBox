<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('界面') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('语言') }}</span>
          <span class="setting-row-desc">{{ t('界面显示语言，切换后立即生效') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="language" :options="languageOptions" :placeholder="t('选择语言')" />
        </div>
      </div>
    </div>
  </section>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('启动与窗口') }}</h3>
      <span class="setting-section-desc">{{ t('应用启动、更新检查，以及点击关闭按钮时的默认行为') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('有更新时自动更新') }}</span>
          <span class="setting-row-desc">{{ t('开启后，应用会自动下载并安装新版本') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="autoUpdate" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('检查更新间隔') }}</span>
          <span class="setting-row-desc">{{ t('应用运行期间按此间隔自动检查新版本') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect
            v-model="updateCheckInterval"
            :options="updateCheckIntervalOptions"
            :disabled="!autoUpdate"
            :placeholder="t('选择间隔')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('开机自动启动') }}</span>
          <span class="setting-row-desc">{{ t('开启后，系统启动时会自动运行本应用') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="autoStart" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('CLI 伴生服务') }}</span>
          <span class="setting-row-desc">{{
            t('仅监听 127.0.0.1，供命令行工具调用应用能力；关闭后命令行无法连接。当前状态：{status}', {
              status: cliStatusText
            })
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch :model-value="cliEnabled" :disabled="cliBusy" @update:model-value="toggleCliServer" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('关闭行为') }}</span>
          <span class="setting-row-desc">{{ t('点击关闭按钮时默认执行的窗口操作') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="closeAction" :options="closeActionOptions" :placeholder="t('选择关闭行为')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('日志级别') }}</span>
          <span class="setting-row-desc">{{ t('控制写入日志文件的详细程度，排查问题时可用调试级别') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="logLevel" :options="logLevelOptions" :placeholder="t('选择日志级别')" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('通知') }}</h3>
    </div>
    <div class="setting-section-body">
      <div v-for="item in notificationItems" :key="item.key" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t(item.label) }}</span>
          <span class="setting-row-desc">{{ t(item.hint) }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect
            v-model="notifications[item.key]"
            :options="notificationChannelOptions"
            :placeholder="t('选择通知方式')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('数据与隐私') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('剪贴板历史持久化') }}</span>
          <span class="setting-row-desc">
            {{ t('开启后历史会保存到本地，重启应用后仍可查看；关闭后仅保留本次运行的记录') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="clipboardPersist" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('保留条数') }}</span>
          <span class="setting-row-desc">
            {{
              t('超出后自动清理最早的记录，置顶记录不受影响；最少保留 {p0} 条，可输入任意整数', {
                p0: clipboardMinEntries
              })
            }}
          </span>
          <span class="setting-row-desc">{{ t('常用值：{p0}', { p0: clipboardPresetHint }) }}</span>
        </div>
        <div class="setting-row-control">
          <AppInput
            v-model="clipboardMaxEntriesModel"
            type="number"
            :min="clipboardMinEntries"
            step="1"
            :disabled="!clipboardPersist"
            :placeholder="t('输入保留条数')"
            @blur="restoreClipboardMaxEntries"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('凭据概览') }}</h3>
      <span class="setting-section-desc">
        {{ t('集中查看本机保存的敏感凭据状态；凭据值不会在此显示，均以加密形式存储') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div v-for="group in credentialGroups" :key="group.id" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ group.label }}</span>
          <span class="setting-row-desc">{{ group.desc }}</span>
        </div>
        <div class="setting-row-control credential-control">
          <span :class="['credential-count', { empty: !group.count }]" :title="group.itemNames">
            {{ group.count ? t('{p0} 项', { p0: group.count }) : t('未配置') }}
          </span>
          <AppButton size="sm" @click="openCredentialGroup(group)">{{ t('管理') }}</AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('团队托管配置') }}</h3>
      <span class="setting-section-desc">
        {{ t('由团队统一管理 AI 策略、数据库安全与扩展来源；托管字段会强制覆盖本机修改') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('托管状态') }}</span>
          <span class="setting-row-desc">
            <template v-if="managedProfileInfo.active">
              {{ t('已启用：{name}', { name: managedProfileInfo.name }) }}
              <template v-if="managedProfileInfo.owner">
                {{ t('（维护者：{owner}）', { owner: managedProfileInfo.owner }) }}
              </template>
            </template>
            <template v-else>{{ t('未启用，所有设置由本机管理') }}</template>
          </span>
          <span
            v-if="managedProfileInfo.active && managedProfileInfo.signature === 'missing'"
            class="setting-row-desc managed-profile-signature-warning"
          >
            {{ t('该配置未签名，已按兼容模式应用；建议团队启用签名后再分发') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="managedProfileBusy" @click="pickManagedProfile">
            {{ managedProfileInfo.active ? t('更新配置') : t('导入配置') }}
          </AppButton>
        </div>
      </div>
      <div v-if="managedProfileInfo.active" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('托管范围') }}</span>
          <span class="setting-row-desc">
            {{ t('来源：{source}', { source: managedProfileSourceLabel }) }}
            <template v-if="managedProfileInfo.updatedAt">
              · {{ t('更新时间：{time}', { time: managedProfileInfo.updatedAt }) }}
            </template>
          </span>
          <div class="managed-profile-tags">
            <span v-for="tag in managedProfileTags" :key="tag" class="managed-profile-tag">{{ tag }}</span>
          </div>
        </div>
        <div class="setting-row-control">
          <AppButton
            v-if="managedProfileInfo.source?.kind === 'url'"
            :disabled="managedProfileBusy"
            @click="refreshManagedProfile"
          >
            {{ t('立即同步') }}
          </AppButton>
          <AppButton :disabled="managedProfileBusy" @click="requestClearManagedProfile">
            {{ t('取消托管') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('从 URL 获取') }}</span>
          <span class="setting-row-desc">{{ t('填写团队发布的托管配置地址（http 或 https），获取后预览再应用') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="path-input-group">
            <AppInput
              v-model="managedProfileUrl"
              type="text"
              placeholder="https://example.com/ntoolbox-managed.json"
              spellcheck="false"
            />
            <AppButton :disabled="managedProfileBusy" @click="previewManagedProfileFromUrl">
              {{ t('获取') }}
            </AppButton>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('配置迁移') }}</h3>
      <span class="setting-section-desc">{{ t('导出或恢复全部设置，导出文件不包含密钥与密码') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导出配置') }}</span>
          <span class="setting-row-desc">{{ t('将当前设置保存为 JSON 文件，便于备份或在其他设备恢复') }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="configTransferBusy" @click="exportSettingsConfig">
            {{ t('导出') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导入配置') }}</span>
          <span class="setting-row-desc">{{ t('从 JSON 文件恢复设置，将覆盖当前全部配置') }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="configTransferBusy" @click="pickSettingsConfigImport">
            {{ t('导入') }}
          </AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('团队共享') }}</h3>
      <span class="setting-section-desc">
        {{
          t(
            '在团队间共享 Recipe、SQL 模板、邮件模板、知识库来源与任务模板；Output 资源包请在任务总览的产物详情导出。导出文件不包含密钥、数据库连接与 MCP 凭据'
          )
        }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导出团队资源') }}</span>
          <span class="setting-row-desc">{{
            t('将本机的 Recipe、SQL 模板、邮件模板、知识库来源与任务模板打包为 JSON 文件')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="teamShareBusy" @click="exportTeamShareBundle">{{ t('导出') }}</AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导入团队资源') }}</span>
          <span class="setting-row-desc">{{
            t('选择文件后先预览新增与重复项，确认后再合并；知识库路径不存在时忽略')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="teamShareBusy" @click="previewTeamShareBundle">{{ t('导入') }}</AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('团队签名') }}</span>
          <span class="setting-row-desc">{{
            teamSigning.configured
              ? t('已配置签名密钥，导出团队资源时会自动签名；接收方需将团队公钥保存为 managed-profile.pub。')
              : t('尚未配置签名密钥。生成后将用于签名团队资源导出。')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton v-if="!teamSigning.configured" :disabled="teamSigningBusy" @click="generateTeamSigning">
            {{ t('生成签名密钥') }}
          </AppButton>
          <AppButton v-else :disabled="!teamSigning.publicKey" @click="copyTeamSigningPublicKey">
            {{ t('复制公钥') }}
          </AppButton>
        </div>
      </div>
      <div v-if="teamShareStatus" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-desc">{{ teamShareStatus }}</span>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('跨设备同步') }}</h3>
      <span class="setting-section-desc">
        {{ t('通过共享文件夹在多台设备间同步非敏感设置；密钥、数据库连接与 MCP 凭据不会写入同步文件') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('同步文件夹') }}</span>
          <span class="setting-row-desc">
            {{ syncInfo.directory || t('未选择，可放在任意云盘或文件同步目录中') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="syncBusy" @click="pickSyncDirectory">
            {{ syncInfo.configured ? t('更换文件夹') : t('选择文件夹') }}
          </AppButton>
          <AppButton v-if="syncInfo.configured" :disabled="syncBusy" @click="stopSync">
            {{ t('停止同步') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('立即同步') }}</span>
          <span class="setting-row-desc">
            {{ syncRemoteHint || syncSummary || t('按分区修改时间合并：较新的修改优先；首次同步以共享文件为准') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton :disabled="syncBusy || !syncInfo.configured" @click="runSyncNow">
            {{ syncBusy ? t('同步中…') : t('立即同步') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动同步') }}</span>
          <span class="setting-row-desc">{{ t('开启后，应用启动及运行期间每 10 分钟自动同步一次') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch
            :model-value="syncInfo.autoSync"
            :disabled="syncBusy || !syncInfo.configured"
            @update:model-value="setSyncAutoSyncEnabled"
          />
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('同步范围') }}</span>
          <span class="setting-row-desc">{{ t('未勾选的分区不会写入共享文件，应用远端数据时也会跳过') }}</span>
          <div class="sync-section-grid">
            <label v-for="item in syncSectionItems" :key="item.id" class="sync-section-item">
              <AppCheckbox
                :model-value="item.enabled"
                :disabled="syncBusy || !syncInfo.configured"
                @update:model-value="toggleSyncSection(item.id, $event)"
              />
              <span>{{ item.label }}</span>
            </label>
          </div>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('设备名称') }}</span>
          <span class="setting-row-desc">{{ t('写入共享文件时用于标识本机，便于识别最近写入设备') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="path-input-group">
            <AppInput v-model="syncDeviceNameDraft" type="text" :placeholder="t('输入设备名称')" spellcheck="false" />
            <AppButton :disabled="syncBusy" @click="saveSyncDeviceName">
              {{ t('保存') }}
            </AppButton>
          </div>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('同步口令') }}</span>
          <span class="setting-row-desc">
            {{
              syncInfo.passphraseSet
                ? t('已设置：共享文件将使用口令加密，其他设备需填写相同口令')
                : t('可选：设置后共享文件以 AES-256 加密，口令只保存在本机')
            }}
          </span>
        </div>
        <div class="setting-row-control">
          <div class="path-input-group">
            <AppInput
              v-model="syncPassphraseDraft"
              type="password"
              :placeholder="t('输入同步口令')"
              spellcheck="false"
            />
            <AppButton :disabled="syncBusy" @click="saveSyncPassphrase">
              {{ t('保存') }}
            </AppButton>
            <AppButton v-if="syncInfo.passphraseSet" :disabled="syncBusy" @click="clearSyncPassphrase">
              {{ t('清除') }}
            </AppButton>
          </div>
        </div>
      </div>
      <div v-if="managedProfileInfo.active" class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('托管配置优先') }}</span>
          <span class="setting-row-desc">{{ t('团队托管字段始终以托管值为准，同步结果不会覆盖这些字段') }}</span>
        </div>
      </div>
    </div>
  </section>

  <MessageDialog
    :visible="syncConfirm.visible"
    type="confirm"
    :title="t('立即同步')"
    :message="syncConfirmMessage"
    @confirm="confirmSyncNow"
    @cancel="cancelSyncConfirm"
    @close="cancelSyncConfirm"
  />

  <MessageDialog
    :visible="syncForceConfirm.visible"
    type="confirm"
    :title="t('覆盖共享文件')"
    :message="syncForceMessage"
    @confirm="confirmForceSync"
    @cancel="cancelSyncForceConfirm"
    @close="cancelSyncForceConfirm"
  />

  <MessageDialog
    :visible="configImportConfirm.visible"
    type="confirm"
    :title="t('导入配置')"
    :message="configImportMessage"
    @confirm="confirmSettingsConfigImport"
    @cancel="cancelSettingsConfigImport"
    @close="cancelSettingsConfigImport"
  />

  <MessageDialog
    :visible="teamPreviewVisible"
    size="lg"
    type="confirm"
    :title="t('导入团队资源预览')"
    :message="teamPreviewMessage"
    @confirm="applyTeamSharePreview"
    @cancel="teamPreviewVisible = false"
    @close="teamPreviewVisible = false"
  />

  <MessageDialog
    :visible="managedProfileConfirm.visible"
    type="confirm"
    :title="managedProfileConfirm.mode === 'clear' ? t('取消团队托管') : t('应用团队托管配置')"
    :message="managedProfileConfirmMessage"
    @confirm="confirmManagedProfileAction"
    @cancel="cancelManagedProfileConfirm"
    @close="cancelManagedProfileConfirm"
  />
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { AppButton, AppInput, AppSwitch, AppCheckbox, AppSelect, MessageDialog } from '@/components'
import { formatDateTime } from '@/utils/format'
import {
  credentialsOverview,
  teamShareExport,
  teamSharePreview,
  teamShareApply,
  teamShareSigningStatus,
  teamShareSigningGenerate,
  cliServerStatus,
  cliServerSetEnabled
} from '@/ipc'
import { copyToClipboard } from '@/utils/clipboard'
import { useConfig, useToast } from '@/composables'
import { CLIPBOARD_HISTORY_MIN_ENTRIES } from '@shared/clipboardSettings'
import { SETTINGS_CONTEXT } from '../settingsContext'

const {
  activeTab,
  autoStart,
  autoUpdate,
  cancelManagedProfileConfirm,
  cancelSettingsConfigImport,
  cancelSyncConfirm,
  cancelSyncForceConfirm,
  clearSyncPassphrase,
  clipboardLimitOptions,
  clipboardMaxEntriesModel,
  clipboardPersist,
  closeAction,
  closeActionOptions,
  configImportConfirm,
  configImportMessage,
  configTransferBusy,
  confirmManagedProfileAction,
  confirmSyncNow,
  confirmForceSync,
  confirmSettingsConfigImport,
  exportSettingsConfig,
  language,
  languageOptions,
  logLevel,
  logLevelOptions,
  managedProfileBusy,
  managedProfileConfirm,
  managedProfileConfirmMessage,
  managedProfileInfo,
  managedProfileSourceLabel,
  managedProfileTags,
  managedProfileUrl,
  notificationChannelOptions,
  notificationItems,
  notifications,
  pickManagedProfile,
  pickSettingsConfigImport,
  pickSyncDirectory,
  previewManagedProfileFromUrl,
  refreshManagedProfile,
  requestClearManagedProfile,
  runSyncNow,
  saveSyncDeviceName,
  saveSyncPassphrase,
  selectTab,
  setSyncAutoSyncEnabled,
  stopSync,
  syncBusy,
  syncConfirm,
  syncConfirmMessage,
  syncDeviceNameDraft,
  syncForceConfirm,
  syncForceMessage,
  syncInfo,
  syncPassphraseDraft,
  syncRemoteHint,
  syncSectionItems,
  toggleSyncSection,
  updateCheckInterval,
  updateCheckIntervalOptions
} = inject(SETTINGS_CONTEXT) as any

const router = useRouter()

const clipboardMinEntries = CLIPBOARD_HISTORY_MIN_ENTRIES
const clipboardPresetHint = computed(() => clipboardLimitOptions.map((option) => option.value).join(' / '))

function restoreClipboardMaxEntries() {
  clipboardMaxEntriesModel.value = null
}

const CREDENTIAL_GROUP_META = {
  ai: { label: 'AI 服务商密钥', desc: '模型服务商的 API Key，可在「模型」中修改', tab: 'api' },
  'image-hosting': {
    label: '图床上传凭据',
    desc: '图床 Token、密码等，可在「图床配置」中修改',
    tab: 'image-hosting'
  },
  proxy: { label: '网络代理凭据', desc: '代理地址中的用户名与密码，可在「网络」中修改', tab: 'network' },
  mcp: { label: 'MCP 连接器凭据', desc: '连接器 env 与 headers 中的敏感值，可在「扩展管理」中维护', tab: 'extensions' },
  database: {
    label: '数据库连接密码',
    desc: '随连接保存的密码，可在数据库页面的连接设置中修改',
    route: '/database'
  },
  http: {
    label: 'HTTP 环境变量',
    desc: '环境变量中的 Token、密钥等敏感值，可在 HTTP 客户端的环境管理中修改',
    route: '/http-client'
  },
  scheduled: {
    label: '计划任务凭据',
    desc: '计划任务请求头与地址中的敏感值，可在计划任务页面中修改',
    route: '/scheduled-tasks'
  }
}

const credentialOverview = ref({ total: 0, groups: [] })

const credentialGroups = computed(() =>
  credentialOverview.value.groups.map((group) => {
    const meta = CREDENTIAL_GROUP_META[group.id]
    const items = Array.isArray(group.items) ? group.items : []
    return {
      id: group.id,
      count: items.length,
      itemNames: items
        .map((item) => item.name)
        .filter(Boolean)
        .join(t('、')),
      label: meta?.label ? t(meta.label) : group.id,
      desc: meta?.desc ? t(meta.desc) : '',
      tab: meta?.tab || '',
      route: meta?.route || ''
    }
  })
)

async function loadCredentialOverview() {
  const overview = await credentialsOverview()
  if (overview && Array.isArray(overview.groups)) credentialOverview.value = overview
}

function openCredentialGroup(group) {
  if (group.route) {
    void router.push(group.route)
    return
  }
  if (group.tab) selectTab(group.tab)
}

onMounted(loadCredentialOverview)
onMounted(loadTeamSigning)
onMounted(loadCliStatus)
watch(activeTab, (tab) => {
  if (tab === 'general') void loadCredentialOverview()
})

const syncSummary = computed(() => {
  const info = syncInfo.value
  if (!info.configured) return ''
  const result = info.lastResult
  const parts = []
  if (info.lastSyncAt) parts.push(t('上次同步：{time}', { time: formatDateTime(info.lastSyncAt, 'datetime') }))
  if (result) {
    parts.push(
      t('应用 {applied} 项 · 推送 {pushed} 项', {
        applied: result.applied?.length || 0,
        pushed: result.pushed?.length || 0
      })
    )
    if (result.conflicts?.length) parts.push(t('{count} 项冲突已合并', { count: result.conflicts.length }))
    if (result.remoteDevice) parts.push(t('最近写入设备：{device}', { device: result.remoteDevice }))
  }
  return parts.join(' · ')
})

const teamShareBusy = ref(false)
const teamShareStatus = ref('')
const teamSigningBusy = ref(false)
const teamSigning = ref({ configured: false, publicKey: '', keyId: '' })
const { config } = useConfig()
const { showSuccess, showError } = useToast()
const cliStatus = ref({ running: false, port: 0 })
const cliBusy = ref(false)
const cliEnabled = computed(() => config.value?.app?.cli_server_enabled !== false)
const cliStatusText = computed(() =>
  cliStatus.value.running
    ? t('运行中 · 127.0.0.1:{port}（使用临时令牌）', { port: cliStatus.value.port || 0 })
    : t('已停止')
)
const teamPreview = ref(null)
const teamPreviewVisible = ref(false)

const teamPreviewMessage = computed(() => {
  const result = teamPreview.value
  if (!result) return ''
  const preview = result.preview || {}
  const recipes = preview.recipes || {}
  const sql = preview.sqlTemplates || {}
  const email = preview.emailTemplates || {}
  const knowledge = preview.knowledge || {}
  const taskTemplates = preview.taskTemplates || {}
  const outputs = preview.outputs || {}
  const lines = [t('文件：{p0}', { p0: result.fileName || '' })]
  lines.push(t(result.signatureStatus === 'verified' ? '签名校验：已通过' : '签名校验：未签名'))
  lines.push(
    t('Recipe：新增 {p0} 个 · 跳过重复 {p1} 个', { p0: recipes.newCount || 0, p1: recipes.duplicateCount || 0 })
  )
  lines.push(t('SQL 模板：新增 {p0} 个 · 跳过相似 {p1} 个', { p0: sql.newCount || 0, p1: sql.duplicateCount || 0 }))
  if (sql.invalidCount) lines.push(t('SQL 模板中有 {p0} 个无法解析，将被忽略', { p0: sql.invalidCount }))
  lines.push(
    t('邮件模板：新增 {p0} 个 · 跳过重复 {p1} 个', {
      p0: email.newCount || 0,
      p1: email.duplicateCount || 0
    })
  )
  lines.push(
    t('知识库来源：新增 {p0} 个 · 已存在 {p1} 个 · 路径不存在 {p2} 个', {
      p0: knowledge.newCount || 0,
      p1: knowledge.duplicateCount || 0,
      p2: knowledge.missingCount || 0
    })
  )
  lines.push(
    t('任务模板：新增 {p0} 个 · 跳过重复 {p1} 个', {
      p0: taskTemplates.newCount || 0,
      p1: taskTemplates.duplicateCount || 0
    })
  )
  lines.push(
    t('运行产物：新增 {p0} 个 · 已存在 {p1} 个', {
      p0: outputs.newCount || 0,
      p1: outputs.duplicateCount || 0
    })
  )
  lines.push(t('导入后合并到当前配置，不会覆盖已有条目。'))
  return lines.join('\n')
})

async function exportTeamShareBundle() {
  if (teamShareBusy.value) return
  teamShareBusy.value = true
  const result = await teamShareExport()
  teamShareBusy.value = false
  if (result?.canceled) return
  if (!result?.success) {
    teamShareStatus.value = result?.error || t('导出团队资源失败')
    return
  }
  const counts = result.counts || {}
  teamShareStatus.value = t(
    '已导出 {p0} 个 Recipe、{p1} 个 SQL 模板、{p2} 个邮件模板、{p3} 个知识库来源、{p4} 个任务模板',
    {
      p0: counts.recipes || 0,
      p1: counts.sqlTemplates || 0,
      p2: counts.emailTemplates || 0,
      p3: counts.knowledge || 0,
      p4: counts.taskTemplates || 0
    }
  )
}

async function loadTeamSigning() {
  const result = await teamShareSigningStatus()
  if (result && typeof result === 'object') {
    teamSigning.value = {
      configured: result.configured === true,
      publicKey: result.publicKey || '',
      keyId: result.keyId || ''
    }
  }
}

async function generateTeamSigning() {
  if (teamSigningBusy.value) return
  teamSigningBusy.value = true
  const result = await teamShareSigningGenerate()
  teamSigningBusy.value = false
  if (!result?.success) {
    teamShareStatus.value = result?.error || t('生成签名密钥失败')
    return
  }
  teamSigning.value = {
    configured: result.configured === true,
    publicKey: result.publicKey || '',
    keyId: result.keyId || ''
  }
  teamShareStatus.value = t('已生成团队签名密钥，请复制公钥并分发给接收方')
}

async function copyTeamSigningPublicKey() {
  if (!teamSigning.value.publicKey) return
  const ok = await copyToClipboard(teamSigning.value.publicKey)
  teamShareStatus.value = ok ? t('已复制团队公钥') : t('复制失败')
}

async function loadCliStatus() {
  const result = await cliServerStatus()
  if (result && typeof result === 'object') {
    cliStatus.value = { running: result.running === true, port: Number(result.port) || 0 }
  }
}

async function toggleCliServer(value) {
  if (cliBusy.value) return
  cliBusy.value = true
  const result = await cliServerSetEnabled(value === true)
  cliBusy.value = false
  if (result && typeof result === 'object') {
    cliStatus.value = { running: result.running === true, port: Number(result.port) || 0 }
  }
  if (result?.success) {
    showSuccess(value === true ? t('CLI 伴生服务已启动') : t('CLI 伴生服务已停止'))
  } else {
    showError(result?.error || t('操作失败'))
  }
}

async function previewTeamShareBundle() {
  if (teamShareBusy.value) return
  teamShareBusy.value = true
  const result = await teamSharePreview()
  teamShareBusy.value = false
  if (result?.canceled) return
  if (!result?.success) {
    teamShareStatus.value = result?.error || t('导入团队资源失败')
    return
  }
  teamPreview.value = result
  teamPreviewVisible.value = true
}

async function applyTeamSharePreview() {
  const token = teamPreview.value?.token
  teamPreviewVisible.value = false
  if (!token || teamShareBusy.value) return
  teamShareBusy.value = true
  const result = await teamShareApply({ token })
  teamShareBusy.value = false
  teamPreview.value = null
  if (!result?.success) {
    teamShareStatus.value = result?.error || t('导入团队资源失败')
    return
  }
  const summary = result.summary || {}
  const recipes = summary.recipes || {}
  const sql = summary.sqlTemplates || {}
  const email = summary.emailTemplates || {}
  const knowledge = summary.knowledge || {}
  const taskTemplates = summary.taskTemplates || {}
  const outputs = summary.outputs || {}
  const skipped =
    (recipes.skipped || 0) +
    (sql.skipped || 0) +
    (email.skipped || 0) +
    (knowledge.skipped || 0) +
    (taskTemplates.skipped || 0) +
    (outputs.skipped || 0)
  let text = t('导入完成：Recipe {p0}、SQL 模板 {p1}、邮件模板 {p2}、知识库来源 {p3}、任务模板 {p4}、运行产物 {p5}', {
    p0: recipes.imported || 0,
    p1: sql.imported || 0,
    p2: email.imported || 0,
    p3: knowledge.imported || 0,
    p4: taskTemplates.imported || 0,
    p5: outputs.imported || 0
  })
  if (skipped) text += t(' · 跳过 {p0} 个重复项', { p0: skipped })
  if (knowledge.missing) text += t(' · {p0} 个知识库路径不存在', { p0: knowledge.missing })
  teamShareStatus.value = text
}
</script>
