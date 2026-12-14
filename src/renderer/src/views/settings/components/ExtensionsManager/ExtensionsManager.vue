<template>
  <div class="extensions-manager">
    <header v-if="showHeader" class="ext-manager-head">
      <div class="ext-manager-title">
        <h3>{{ title || t('扩展管理') }}</h3>
        <p>{{ categoryHint }}</p>
      </div>
      <div class="ext-header-actions">
        <AppButton type="button" :disabled="loading || Boolean(busyName)" @click="refresh">
          {{ t('刷新') }}
        </AppButton>

        <template v-if="category === 'plugins'">
          <AppButton type="button" :disabled="Boolean(busyName)" @click="checkUpdates()">
            {{ busyName === 'plugin-updates' ? t('检查中…') : t('检查更新') }}
          </AppButton>
          <AppButton type="button" :disabled="Boolean(busyName)" @click="openPluginDirectory">
            {{ t('打开插件目录') }}
          </AppButton>
          <div ref="installMenuRef" class="ext-install">
            <AppButton
              ref="installTriggerRef"
              type="button"
              variant="primary"
              :disabled="Boolean(busyName)"
              aria-haspopup="menu"
              :aria-expanded="installMenuOpen"
              @click="toggleInstallMenu"
            >
              {{ t('安装插件') }}
              <AppIcon name="chevron-down" class="ext-install-caret" :class="{ open: installMenuOpen }" />
            </AppButton>
            <Transition name="ext-install-pop">
              <div v-if="installMenuOpen" v-clamp-viewport class="ext-install-menu" role="menu">
                <button
                  type="button"
                  class="ext-install-option"
                  role="menuitem"
                  @click="chooseInstall('plugin-folder')"
                >
                  <span class="ext-install-option-label">{{ t('从本地目录添加') }}</span>
                  <span class="ext-install-option-hint">{{ t('选择包含 plugin.json 的文件夹') }}</span>
                </button>
                <button
                  type="button"
                  class="ext-install-option"
                  role="menuitem"
                  @click="chooseInstall('plugin-source')"
                >
                  <span class="ext-install-option-label">{{ t('安装第三方插件') }}</span>
                  <span class="ext-install-option-hint">{{ t('从 npm、GitHub 或本地目录安装') }}</span>
                </button>
              </div>
            </Transition>
          </div>
        </template>

        <template v-else-if="category === 'skills'">
          <AppButton type="button" :disabled="Boolean(busyName)" @click="importSkillPackage">
            {{ t('导入技能') }}
          </AppButton>
          <div ref="installMenuRef" class="ext-install">
            <AppButton
              ref="installTriggerRef"
              type="button"
              variant="primary"
              :disabled="Boolean(busyName)"
              aria-haspopup="menu"
              :aria-expanded="installMenuOpen"
              @click="toggleInstallMenu"
            >
              {{ t('安装技能') }}
              <AppIcon name="chevron-down" class="ext-install-caret" :class="{ open: installMenuOpen }" />
            </AppButton>
            <Transition name="ext-install-pop">
              <div v-if="installMenuOpen" v-clamp-viewport class="ext-install-menu" role="menu">
                <button type="button" class="ext-install-option" role="menuitem" @click="chooseInstall('folder')">
                  <span class="ext-install-option-label">{{ t('从本地目录添加') }}</span>
                  <span class="ext-install-option-hint">{{ t('选择包含 skill.json 的文件夹') }}</span>
                </button>
                <button type="button" class="ext-install-option" role="menuitem" @click="chooseInstall('source')">
                  <span class="ext-install-option-label">{{ t('安装第三方技能') }}</span>
                  <span class="ext-install-option-hint">{{ t('从 npm、GitHub 或本地目录安装') }}</span>
                </button>
                <button type="button" class="ext-install-option" role="menuitem" @click="chooseInstall('agent')">
                  <span class="ext-install-option-label">{{ t('让 Agent 创建技能') }}</span>
                  <span class="ext-install-option-hint">{{ t('在 AI 助手中生成技能包') }}</span>
                </button>
              </div>
            </Transition>
          </div>
        </template>
      </div>
    </header>

    <nav v-if="showTabs" class="ext-tabs ext-categories" :aria-label="t('扩展分类')">
      <button
        v-for="item in categories"
        :key="item.key"
        type="button"
        class="ext-tab"
        :class="{ active: category === item.key }"
        @click="switchCategory(item.key)"
      >
        {{ t(item.label) }}
        <span>{{ item.count }}</span>
      </button>
    </nav>

    <section v-if="category === 'connectors'" class="ext-connectors">
      <McpServerPanel />
      <McpSettingsPanel />
      <section class="ext-audit">
        <header class="ext-audit-head">
          <div class="ext-audit-title">
            <strong>{{ t('调用审计') }}</strong>
            <span>{{ t('最近 {count} 条 MCP 工具调用记录', { count: auditEntries.length }) }}</span>
          </div>
          <div class="ext-audit-actions">
            <AppButton type="button" :disabled="auditLoading" @click="loadAudit()">
              {{ auditLoading ? t('刷新中…') : t('刷新') }}
            </AppButton>
            <AppButton type="button" :disabled="auditLoading || !auditEntries.length" @click="clearAudit">
              {{ t('清空日志') }}
            </AppButton>
          </div>
        </header>
        <div v-if="!auditEntries.length" class="ext-audit-empty">
          {{ t('暂无调用记录；AI 助手调用 MCP 工具后会记录在这里。') }}
        </div>
        <ul v-else class="ext-audit-list">
          <li v-for="(entry, index) in auditEntries" :key="`${entry.time}-${index}`" class="ext-audit-row">
            <span class="ext-audit-state" :class="{ 'is-error': entry.status === 'error' }">
              {{ entry.status === 'error' ? t('失败') : t('成功') }}
            </span>
            <code class="ext-audit-tool">{{ entry.server }} · {{ entry.tool }}</code>
            <span v-if="entry.error" class="ext-audit-error">{{ entry.error }}</span>
            <span class="ext-audit-time">{{ formatAuditTime(entry.time) }}</span>
            <span class="ext-audit-duration">{{ entry.durationMs }} ms</span>
          </li>
        </ul>
      </section>
    </section>

    <template v-else>
      <section class="ext-summary">
        <span class="ext-summary-item">
          {{ t('插件') }} <strong>{{ counts.plugins }}</strong>
        </span>
        <span class="ext-summary-item">
          {{ t('技能') }} <strong>{{ counts.total }}</strong>
          <span class="ext-summary-note">{{
            t('内置 {builtin} · 已安装 {installed}', { builtin: counts.builtin, installed: counts.installed })
          }}</span>
        </span>
        <span class="ext-summary-item">
          {{ t('连接器') }} <strong>{{ connectorCount }}</strong>
        </span>
        <span class="ext-summary-item" :class="{ 'is-active': counts.updates > 0 }">
          {{ t('可更新') }} <strong>{{ counts.updates }}</strong>
        </span>
      </section>

      <section class="ext-toolbar">
        <div class="ext-search">
          <AppIcon name="search" />
          <AppInput v-model="search" type="text" plain :placeholder="searchPlaceholder" />
        </div>
        <div v-if="category === 'skills'" class="ext-tabs">
          <button
            v-for="tab in filterTabs"
            :key="tab.key"
            type="button"
            class="ext-tab"
            :class="{ active: filter === tab.key }"
            @click="filter = tab.key"
          >
            {{ t(tab.label) }}
            <span>{{ tab.count }}</span>
          </button>
        </div>
      </section>

      <div v-if="loading" class="ext-state">
        <span class="ext-spinner" />
        {{ t('正在加载扩展…') }}
      </div>
      <EmptyState
        v-else-if="category === 'plugins' && !filteredPlugins.length"
        class="ext-empty"
        :title="emptyTitle"
        :description="emptyHint"
      />
      <section v-else-if="category === 'plugins'" class="ext-grid">
        <article
          v-for="plugin in filteredPlugins"
          :key="plugin.name"
          class="ext-card"
          :class="{ 'is-disabled': !isPluginEnabled(plugin) }"
        >
          <div class="ext-card-head">
            <span class="ext-icon" v-html="getSkillIcon('plugin', 'general')" />
            <div class="ext-card-title">
              <h3>{{ plugin.name }}</h3>
              <span v-if="plugin.version" class="ext-version">v{{ plugin.version }}</span>
            </div>
            <span class="ext-badge" :class="pluginBadgeTone(plugin)">{{ pluginBadgeText(plugin) }}</span>
            <AppSwitch
              :model-value="isPluginEnabled(plugin)"
              :disabled="Boolean(busyName)"
              :aria-label="(isPluginEnabled(plugin) ? t('停用') : t('启用')) + ' ' + plugin.name"
              @change="togglePlugin(plugin)"
            />
          </div>

          <p class="ext-card-path ext-card-path-split" :title="plugin.path">
            <span class="ext-card-path-label">{{ t('安装位置') }}</span>
            <span class="ext-card-path-value">{{ plugin.path }}</span>
          </p>

          <p class="ext-desc">
            {{ plugin.description || t('插件包，包含随包安装的技能、连接器、命令、模板与沙箱动作。') }}
          </p>

          <div class="ext-plugin-parts">
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('技能') }}</span>
              <span v-if="!plugin.skills.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span
                v-for="name in plugin.skills"
                :key="name"
                class="ext-tag"
                :class="{ 'is-missing': plugin.missingSkills.includes(name) }"
                :title="plugin.missingSkills.includes(name) ? t('技能已被单独卸载') : name"
              >
                {{ name }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('连接器') }}</span>
              <span v-if="!plugin.connectors.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span
                v-for="name in plugin.connectors"
                :key="name"
                class="ext-tag"
                :class="{ 'is-missing': plugin.missingConnectors.includes(name) }"
                :title="plugin.missingConnectors.includes(name) ? t('连接器已在配置中移除') : name"
              >
                {{ name }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('命令') }}</span>
              <span v-if="!plugin.commands.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span v-for="command in plugin.commands" :key="command.id" class="ext-tag" :title="command.title">
                {{ command.title }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('模板') }}</span>
              <span v-if="!plugin.templates.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span v-for="template in plugin.templates" :key="template.id" class="ext-tag" :title="template.name">
                {{ template.name }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('只读面板') }}</span>
              <span v-if="!plugin.panels?.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <button
                v-for="panel in plugin.panels || []"
                :key="panel.id"
                type="button"
                class="ext-tag"
                :title="panel.description || panel.title"
                @click="openPluginPanelEntry(plugin, panel)"
              >
                {{ panel.title }}
              </button>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('Provider') }}</span>
              <span v-if="!plugin.providers?.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span
                v-for="provider in plugin.providers || []"
                :key="provider.id"
                class="ext-tag"
                :title="provider.description || provider.name"
              >
                {{ provider.name }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('模块') }}</span>
              <span v-if="!plugin.modules?.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span
                v-for="module in plugin.modules || []"
                :key="module.id"
                class="ext-tag"
                :title="module.description || module.title"
              >
                {{ module.title }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('沙箱动作') }}</span>
              <span v-if="!plugin.sandbox?.actions?.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <button
                v-for="action in plugin.sandbox?.actions || []"
                :key="action.id"
                type="button"
                class="ext-tag ext-sandbox-action"
                :title="action.description || action.title"
                :disabled="!isPluginEnabled(plugin) || busyAction === `${plugin.name}:${action.id}`"
                @click="runSandboxAction(plugin, action)"
              >
                {{ action.title }}
              </button>
            </div>
            <div v-if="plugin.sandbox?.permissions?.length" class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('沙箱权限') }}</span>
              <span v-for="permission in plugin.sandbox.permissions" :key="permission" class="ext-tag ext-tag-muted">
                {{ sandboxPermissionLabel(permission) }}
              </span>
              <span class="ext-plugin-part-empty">
                {{ plugin.sandboxApproved ? t('已授权') : t('首次运行需授权') }}
              </span>
            </div>
            <div class="ext-plugin-part">
              <span class="ext-plugin-part-label">{{ t('插件权限') }}</span>
              <span v-if="!plugin.permissions?.length" class="ext-plugin-part-empty">{{ t('无') }}</span>
              <span v-for="permission in plugin.permissions || []" :key="permission" class="ext-tag ext-tag-muted">
                {{ t(pluginPermissionLabel(permission)) }}
              </span>
            </div>
          </div>

          <div class="ext-meta">
            <span>{{ plugin.author || t('未知作者') }}</span>
            <span v-if="plugin.apiVersion">API v{{ plugin.apiVersion }}</span>
            <span>{{ plugin.source }}</span>
          </div>

          <div class="ext-actions">
            <AppButton
              v-if="canUpdatePlugin(plugin)"
              type="button"
              variant="primary"
              :disabled="Boolean(busyName)"
              @click="updatePluginEntry(plugin)"
            >
              {{
                busyName === `plugin-update:${plugin.name}`
                  ? t('更新中…')
                  : t('更新 v{version}', { version: pluginUpdateInfo(plugin).latestVersion })
              }}
            </AppButton>
            <AppButton
              v-else-if="canReinstallPlugin(plugin)"
              type="button"
              :disabled="Boolean(busyName)"
              @click="updatePluginEntry(plugin)"
            >
              {{ busyName === `plugin-update:${plugin.name}` ? t('重装中…') : t('重新安装') }}
            </AppButton>
            <AppButton
              v-if="plugin.canRollback"
              type="button"
              :disabled="Boolean(busyName)"
              @click="requestPluginRollback(plugin)"
            >
              {{ t('回滚') }}
            </AppButton>
            <AppButton type="button" variant="ghost" :disabled="loading" @click="refresh">
              {{ t('刷新状态') }}
            </AppButton>
            <AppButton
              type="button"
              variant="danger"
              :disabled="Boolean(busyName)"
              @click="requestPluginUninstall(plugin)"
            >
              {{ t('卸载插件') }}
            </AppButton>
          </div>
        </article>
      </section>
      <EmptyState v-else-if="!filteredSkills.length" class="ext-empty" :title="emptyTitle" :description="emptyHint" />
      <section v-else class="ext-grid">
        <article
          v-for="skill in filteredSkills"
          :key="skill.name"
          class="ext-card"
          :class="{ 'is-disabled': !isSkillEnabled(skill) }"
        >
          <div class="ext-card-head">
            <span class="ext-icon" v-html="getSkillIcon(skill.icon, skill.category)" />
            <div class="ext-card-title">
              <h3>{{ skill.name }}</h3>
              <span class="ext-version">v{{ skill.version }}</span>
            </div>
            <span class="ext-badge" :class="badgeTone(skill)">{{ badgeText(skill) }}</span>
            <AppSwitch
              :model-value="isSkillEnabled(skill)"
              :disabled="Boolean(busyName)"
              :aria-label="(isSkillEnabled(skill) ? t('停用') : t('启用')) + ' ' + skill.name"
              @change="toggleEnabled(skill)"
            />
          </div>

          <p v-if="skill.path" class="ext-card-path ext-card-path-split" :title="skill.path">
            <span class="ext-card-path-label">{{ t('安装位置') }}</span>
            <span class="ext-card-path-value">{{ skill.path }}</span>
          </p>

          <template v-if="editingName === skill.name">
            <div class="ext-desc-editor">
              <AppTextarea
                v-model="descriptionDraft"
                rows="3"
                spellcheck="false"
                :placeholder="t('输入技能描述')"
                :disabled="busyName === `desc:${skill.name}`"
              />
              <div class="ext-desc-actions">
                <AppButton
                  type="button"
                  variant="primary"
                  :disabled="busyName === `desc:${skill.name}`"
                  @click="saveDescription(skill)"
                >
                  {{ t('保存描述') }}
                </AppButton>
                <AppButton type="button" @click="cancelEditDescription">
                  {{ t('取消') }}
                </AppButton>
                <AppButton
                  v-if="overrides[skill.name]?.description"
                  type="button"
                  variant="ghost"
                  :disabled="busyName === `desc:${skill.name}`"
                  @click="resetDescription(skill)"
                >
                  {{ t('恢复原始描述') }}
                </AppButton>
              </div>
            </div>
          </template>
          <p v-else class="ext-desc">{{ skill.description }}</p>

          <div v-if="skill.tags?.length" class="ext-tags">
            <span v-for="tag in skill.tags.slice(0, 4)" :key="tag" class="ext-tag">{{ tag }}</span>
          </div>

          <div class="ext-meta">
            <span>{{ skill.author || t('未知作者') }}</span>
            <span>{{ t(getCategoryLabel(skill.category)) }}</span>
            <span v-if="skill.source === 'clawhub'" class="market-source remote">ClawHub</span>
            <span>{{ skill.hasHandler ? t('脚本执行') : t('Prompt 技能') }}</span>
            <span
              v-if="skill.approvalRequired"
              :class="skill.handlerApproved ? 'ext-approval-ok' : 'ext-approval-pending'"
            >
              {{ skill.handlerApproved ? t('脚本已授权') : t('脚本待授权') }}
            </span>
          </div>

          <div class="ext-actions">
            <AppButton type="button" variant="ghost" @click="showDetails(skill)">
              {{ t('详情') }}
            </AppButton>
            <AppButton
              v-if="skill.approvalRequired && !skill.handlerApproved"
              type="button"
              variant="primary"
              :disabled="Boolean(busyName)"
              @click="approveSkillScript(skill)"
            >
              {{ t('授权脚本') }}
            </AppButton>
            <template v-if="category === 'skills'">
              <AppButton type="button" variant="ghost" @click="startEditDescription(skill)">
                {{ t('编辑描述') }}
              </AppButton>
              <AppButton type="button" :disabled="Boolean(busyName)" @click="exportSkill(skill)">
                {{ t('导出技能') }}
              </AppButton>
            </template>
            <AppButton
              v-if="marketUpdate(skill)"
              type="button"
              variant="primary"
              :disabled="Boolean(busyName)"
              @click="updateExtension(skill)"
            >
              {{
                busyName === skill.name ? t('更新中…') : t('更新 v{version}', { version: marketUpdate(skill).version })
              }}
            </AppButton>
            <AppButton
              v-if="skill.canUninstall"
              type="button"
              variant="danger"
              :disabled="Boolean(busyName)"
              @click="requestUninstall(skill)"
            >
              {{ t('卸载') }}
            </AppButton>
            <span v-else class="ext-lock">
              <AppIcon name="lock" />
              {{ t('不可卸载') }}
            </span>
          </div>
        </article>
      </section>
    </template>

    <SkillDetailDialog
      :visible="detailVisible"
      :skill="detailSkill"
      :badge-text="detailSkill ? badgeText(detailSkill) : ''"
      :badge-tone="detailSkill ? badgeTone(detailSkill) : 'info'"
      @close="detailVisible = false"
    >
      <template #actions>
        <AppButton
          v-if="detailSkill?.canUninstall"
          type="button"
          variant="danger"
          :disabled="Boolean(busyName)"
          @click="requestUninstall(detailSkill)"
        >
          {{ t('卸载扩展') }}
        </AppButton>
      </template>
    </SkillDetailDialog>

    <MessageDialog
      :visible="confirmVisible"
      type="confirm"
      :title="t('卸载扩展')"
      :message="confirmMessage"
      @confirm="confirmUninstall"
      @cancel="cancelUninstall"
    />

    <MessageDialog
      :visible="pluginConfirmVisible"
      type="confirm"
      :title="t(pluginConfirmMode === 'rollback' ? '回滚插件' : '卸载插件')"
      :message="pluginConfirmMessage"
      @confirm="confirmPluginAction"
      @cancel="cancelPluginUninstall"
    />

    <PluginInstallDialog
      :visible="installDialogVisible"
      :kind="installDialogKind"
      @close="installDialogVisible = false"
      @installed="onBundleInstalled"
    />
  </div>
</template>

<script setup lang="ts">
import type { ExtensionsManagerProps } from './types'
import { t } from '@/i18n'
import { getSkillIcon } from '@/utils/skillIcons'
import { getCategoryLabel } from '@/utils/skillMeta'
import MessageDialog from '@/components/base/MessageDialog/MessageDialog.vue'
import PluginInstallDialog from '@/components/business/PluginInstallDialog/PluginInstallDialog.vue'
import SkillDetailDialog from '@/components/business/SkillDetailDialog/SkillDetailDialog.vue'
import McpSettingsPanel from '../McpSettingsPanel/McpSettingsPanel.vue'
import McpServerPanel from '../McpServerPanel/McpServerPanel.vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'
import AppSwitch from '@/components/base/AppSwitch/AppSwitch.vue'
import EmptyState from '@/components/base/EmptyState/EmptyState.vue'
import AppTextarea from '@/components/base/AppTextarea/AppTextarea.vue'
import { useExtensionsManager } from './useExtensionsManager'
import '@/styles/extensions.css'

const props = withDefaults(defineProps<ExtensionsManagerProps>(), {
  initialCategory: 'plugins',
  showHeader: true,
  showTabs: true,
  title: ''
})

const {
  category,
  loading,
  busyName,
  search,
  filter,
  counts,
  categories,
  categoryHint,
  filterTabs,
  searchPlaceholder,
  emptyTitle,
  emptyHint,
  refresh,
  switchCategory,
  connectorCount,
  auditEntries,
  auditLoading,
  loadAudit,
  clearAudit,
  formatAuditTime,
  marketUpdate,
  updateExtension,
  installMenuOpen,
  installMenuRef,
  installTriggerRef,
  installDialogVisible,
  installDialogKind,
  toggleInstallMenu,
  chooseInstall,
  onBundleInstalled,
  importSkillPackage,
  filteredPlugins,
  pluginConfirmVisible,
  pluginConfirmMessage,
  isPluginEnabled,
  pluginUpdateInfo,
  canUpdatePlugin,
  canReinstallPlugin,
  pluginBadgeText,
  pluginBadgeTone,
  openPluginDirectory,
  checkUpdates,
  togglePlugin,
  updatePluginEntry,
  requestPluginRollback,
  confirmPluginAction,
  pluginConfirmMode,
  requestPluginUninstall,
  cancelPluginUninstall,
  openPluginPanelEntry,
  detailVisible,
  detailSkill,
  confirmVisible,
  confirmMessage,
  editingName,
  descriptionDraft,
  filteredSkills,
  isSkillEnabled,
  badgeText,
  badgeTone,
  approveSkillScript,
  exportSkill,
  toggleEnabled,
  startEditDescription,
  cancelEditDescription,
  saveDescription,
  resetDescription,
  showDetails,
  requestUninstall,
  cancelUninstall,
  confirmUninstall,
  overrides,
  busyAction,
  runSandboxAction,
  sandboxPermissionLabel,
  pluginPermissionLabel
} = useExtensionsManager(props)
</script>
