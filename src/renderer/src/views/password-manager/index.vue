<template>
  <PageLayout
    tool-path="/password-manager"
    page-class="password-manager-page"
    :show-toolbar="vaultReady && !vaultLocked"
  >
    <template #actions>
      <div class="vault-toolbar">
        <template v-if="!vaultLocked">
          <AppButton variant="primary" size="sm" @click="openCreateEntry()">
            <AppIcon name="plus" size="14" />
            {{ t('新建密码') }}
          </AppButton>
          <AppButton size="sm" @click="openGenerator()">
            <AppIcon name="key-generate" size="14" />
            {{ t('生成密码') }}
          </AppButton>
          <AppButton size="sm" @click="startCreateGroup()">
            <AppIcon name="folder-plus" size="14" />
            {{ t('新建分组') }}
          </AppButton>
          <span class="toolbar-divider" />
          <AppButton size="sm" :disabled="!selectedEntry" @click="openEditEntry()">
            <AppIcon name="edit" size="14" />
            {{ t('编辑') }}
          </AppButton>
          <AppButton variant="danger" size="sm" :disabled="!selectedEntry" @click="confirmDeleteEntry(selectedEntry)">
            <AppIcon name="trash" :size="14" />
            {{ t('删除') }}
          </AppButton>
        </template>
        <span class="toolbar-spacer" />
        <label v-if="!vaultLocked" class="vault-search">
          <AppIcon name="search" :size="14" />
          <AppInput
            ref="searchInput"
            v-model="searchText"
            plain
            :placeholder="t('搜索 (Ctrl+F)...')"
            @keyup.esc="searchText = ''"
          />
          <button v-if="searchText" type="button" class="search-clear" @click="searchText = ''">
            <AppIcon name="close" :size="12" />
          </button>
        </label>
      </div>
    </template>

    <div v-if="vaultReady && vaultLocked" class="page-body vault-page vault-lock-page">
      <form class="vault-lock-card" @submit.prevent="submitMasterPassword">
        <div class="vault-lock-icon">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8">
            <rect x="4" y="10" width="16" height="10" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            <circle cx="12" cy="15" r="1.4" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <h2>{{ vaultInitialized ? t('解锁密码保险库') : t('设置管理密码') }}</h2>
        <p class="vault-lock-desc">
          {{
            vaultInitialized
              ? t('输入管理密码以查看加密保存的密码条目。')
              : t('首次使用密码管理，需要先设置一个管理密码。')
          }}
        </p>
        <label class="vault-lock-field">
          <span>{{ t('管理密码') }}</span>
          <AppInput
            ref="masterInput"
            v-model="masterPassword"
            type="password"
            :maxlength="MAX_MASTER_PASSWORD_LENGTH"
            :autocomplete="vaultInitialized ? 'current-password' : 'new-password'"
            :placeholder="t('请输入管理密码')"
            @input="masterError = ''"
          />
        </label>
        <label v-if="!vaultInitialized" class="vault-lock-field">
          <span>{{ t('确认管理密码') }}</span>
          <AppInput
            v-model="masterConfirm"
            type="password"
            :maxlength="MAX_MASTER_PASSWORD_LENGTH"
            autocomplete="new-password"
            :placeholder="t('再次输入管理密码')"
            @input="masterError = ''"
          />
        </label>
        <p v-if="!vaultInitialized" class="vault-lock-hint">{{ t('请牢记管理密码，每次进入密码管理都需要输入。') }}</p>
        <p v-if="masterError" class="vault-lock-error">{{ masterError }}</p>
        <AppButton type="submit" variant="primary" class="vault-lock-submit" :disabled="masterBusy">
          {{ vaultInitialized ? t('解锁') : t('设置并进入') }}
        </AppButton>
      </form>
    </div>

    <div v-else-if="vaultReady" class="page-body vault-page">
      <div class="vault-shell">
        <aside class="vault-sidebar">
          <div class="tree-section">
            <div
              class="tree-node"
              :class="{ selected: isRootActive }"
              @contextmenu.prevent="openGroupContextMenu($event, null)"
            >
              <button
                type="button"
                class="tree-toggle"
                :aria-expanded="rootExpanded"
                @click="rootExpanded = !rootExpanded"
              >
                <AppIcon name="chevron-right" :class="{ open: rootExpanded }" />
              </button>
              <button type="button" class="tree-label" @click="selectGroup(null)">
                <span class="node-icon">
                  <AppIcon name="home" />
                </span>
                <span class="node-name">{{ t('根分组') }}</span>
                <span class="node-count">{{ rootCount }}</span>
              </button>
            </div>

            <template v-if="rootExpanded">
              <div
                v-for="node in treeNodes"
                :key="node.group.id"
                class="tree-node"
                :class="{ selected: isGroupActive(node.group) }"
                @contextmenu.prevent="openGroupContextMenu($event, node.group)"
              >
                <span class="tree-indent" :style="{ width: `${4 + (node.depth - 1) * 12}px` }" />
                <button
                  v-if="hasChildGroups(node.group.id)"
                  type="button"
                  class="tree-toggle"
                  :aria-expanded="!isGroupCollapsed(node.group.id)"
                  @click="toggleGroupExpanded(node.group.id)"
                >
                  <AppIcon name="chevron-right" :class="{ open: !isGroupCollapsed(node.group.id) }" />
                </button>
                <span v-else class="tree-toggle-spacer" />
                <button type="button" class="tree-label" @click="selectGroup(node.group.id)">
                  <span class="node-icon">
                    <AppIcon name="folder" />
                  </span>
                  <span class="node-name">{{ node.group.name }}</span>
                  <span class="node-count">{{ groupEntryCount(node.group.id) }}</span>
                </button>
                <div class="node-actions">
                  <AppButton icon size="sm" :title="t('编辑分组')" @click.stop="startEditGroup(node.group)">
                    <AppIcon name="edit" size="14" />
                  </AppButton>
                  <AppButton
                    icon
                    variant="danger"
                    size="sm"
                    :title="t('删除分组')"
                    @click.stop="confirmDeleteGroup(node.group)"
                  >
                    <AppIcon name="trash" :size="14" />
                  </AppButton>
                </div>
              </div>
              <div v-if="!groups.length" class="tree-empty">{{ t('暂无分组') }}</div>
            </template>
          </div>

          <div class="filter-section">
            <div class="filter-heading">{{ t('搜索与标签') }}</div>
            <button
              type="button"
              class="filter-item"
              :class="{ active: hasFilter }"
              :disabled="!hasFilter"
              @click="clearFilters"
            >
              <AppIcon name="search-x" :size="14" />
              <span class="filter-label">{{ t('清除搜索') }}</span>
            </button>
            <button type="button" class="filter-item" :class="{ active: showAll }" @click="selectAllEntries">
              <AppIcon name="list" size="14" />
              <span class="filter-label">{{ t('所有条目') }}</span>
              <span class="filter-count">{{ entries.length }}</span>
            </button>

            <template v-if="allTags.length">
              <div class="filter-heading tags">{{ t('标签') }}</div>
              <button
                v-for="tag in allTags"
                :key="tag"
                type="button"
                class="filter-item"
                :class="{ active: activeTag === tag }"
                @click="toggleTag(tag)"
              >
                <AppIcon name="tag" size="14" />
                <span class="filter-label">{{ tag }}</span>
                <span class="filter-count">{{ tagCounts.get(tag) }}</span>
              </button>
            </template>
          </div>

          <div class="vault-note">
            <AppIcon name="lock" size="13" />
            {{ t('全部数据加密保存在本机') }}
          </div>
        </aside>

        <section class="vault-list">
          <div class="list-scroll">
            <table class="entry-table">
              <colgroup>
                <col class="col-title" />
                <col class="col-user" />
                <col class="col-url" />
                <col class="col-notes" />
                <col class="col-time" />
                <col class="col-actions" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" class="sortable" :title="t('排序')" @click="toggleSort('title')">
                    <span class="th-label">
                      <AppIcon name="lock" size="13" />
                      {{ t('标题') }}
                    </span>
                    <span v-if="sortKey === 'title'" class="sort-arrow" :class="{ desc: sortDir === 'desc' }"> ▲ </span>
                  </th>
                  <th scope="col" class="sortable" :title="t('排序')" @click="toggleSort('username')">
                    {{ t('用户名') }}
                    <span v-if="sortKey === 'username'" class="sort-arrow" :class="{ desc: sortDir === 'desc' }">
                      ▲
                    </span>
                  </th>
                  <th scope="col" class="sortable" :title="t('排序')" @click="toggleSort('url')">
                    {{ t('URL 地址') }}
                    <span v-if="sortKey === 'url'" class="sort-arrow" :class="{ desc: sortDir === 'desc' }">▲</span>
                  </th>
                  <th scope="col" class="sortable" :title="t('排序')" @click="toggleSort('notes')">
                    {{ t('备注') }}
                    <span v-if="sortKey === 'notes'" class="sort-arrow" :class="{ desc: sortDir === 'desc' }">▲</span>
                  </th>
                  <th scope="col" class="sortable" :title="t('排序')" @click="toggleSort('updatedAt')">
                    {{ t('修改时间') }}
                    <span v-if="sortKey === 'updatedAt'" class="sort-arrow" :class="{ desc: sortDir === 'desc' }">
                      ▲
                    </span>
                  </th>
                  <th scope="col" class="col-actions-head" />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="entry in visibleEntries"
                  :key="entry.id"
                  :class="{ selected: entry.id === selectedEntryId }"
                  @click="selectedEntryId = entry.id"
                  @dblclick="openEditEntry(entry)"
                >
                  <td>
                    <div class="cell-title">
                      <span class="cell-icon">
                        <AppIcon name="key" />
                      </span>
                      <span class="cell-text" :title="entry.title">{{ entry.title }}</span>
                    </div>
                  </td>
                  <td :title="entry.username">{{ entry.username || '—' }}</td>
                  <td>
                    <button
                      v-if="entry.url"
                      type="button"
                      class="url-link"
                      :title="entry.url"
                      @click.stop="openUrl(entry.url)"
                    >
                      {{ entry.url }}
                    </button>
                    <span v-else class="cell-muted">—</span>
                  </td>
                  <td :title="entry.notes">{{ entry.notes || '—' }}</td>
                  <td :title="formatDateTime(entry.updatedAt)">
                    {{ formatDateTime(entry.updatedAt, 'datetime') || '—' }}
                  </td>
                  <td class="cell-actions" @click.stop>
                    <div class="row-actions">
                      <AppButton
                        icon
                        size="sm"
                        :title="t('复制')"
                        :disabled="!entry.username"
                        @click="copyText(entry.username)"
                      >
                        <AppIcon name="user" size="14" />
                      </AppButton>
                      <AppButton
                        icon
                        size="sm"
                        :title="t('复制密码')"
                        :disabled="!entry.hasPassword"
                        @click="copyEntryPassword(entry)"
                      >
                        <AppIcon name="key" size="14" />
                      </AppButton>
                      <AppButton icon size="sm" :title="t('编辑')" @click="openEditEntry(entry)">
                        <AppIcon name="edit" size="14" />
                      </AppButton>
                      <AppButton icon variant="danger" size="sm" :title="t('删除')" @click="confirmDeleteEntry(entry)">
                        <AppIcon name="trash" :size="14" />
                      </AppButton>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            <div v-if="!visibleEntries.length" class="list-empty">
              <AppIcon name="lock" :stroke-width="1.6" />
              <p>{{ entries.length ? t('没有匹配的密码') : t('暂无密码条目') }}</p>
              <AppButton v-if="!entries.length" variant="primary" size="sm" @click="openCreateEntry()">
                {{ t('新建密码') }}
              </AppButton>
            </div>
          </div>

          <footer class="list-status">
            <span class="status-scope">{{ scopeLabel }}</span>
            <span>·</span>
            <span>{{ t('共 {count} 条', { count: visibleEntries.length }) }}</span>
          </footer>
        </section>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="editorVisible" class="vault-modal-overlay">
        <div class="vault-modal" role="dialog" aria-modal="true">
          <header class="vault-modal-header">
            <div class="vault-modal-heading">
              <h2>{{ creating ? t('新建密码') : t('编辑密码') }}</h2>
              <span class="vault-modal-sub">{{ editorGroupName }}</span>
            </div>
            <AppButton type="button" icon :title="t('取消')" @click="closeEditor">
              <AppIcon name="close" :size="16" />
            </AppButton>
          </header>

          <div class="vault-modal-body">
            <div class="form-grid">
              <div class="field field-wide">
                <label class="field-label">{{ t('标题') }}</label>
                <AppInput ref="titleInput" v-model="form.title" maxlength="120" :placeholder="t('例如：GitHub')" />
              </div>

              <div class="field">
                <label class="field-label">{{ t('用户名') }}</label>
                <div class="inline-control">
                  <AppInput v-model="form.username" maxlength="200" autocomplete="off" :placeholder="t('用户名')" />
                  <AppButton icon :title="t('复制')" :disabled="!form.username" @click="copyText(form.username)">
                    <AppIcon name="copy" :size="14" />
                  </AppButton>
                </div>
              </div>

              <div class="field">
                <label class="field-label">{{ t('密码') }}</label>
                <div class="inline-control">
                  <AppInput
                    v-model="form.password"
                    :type="formPasswordVisible ? 'text' : 'password'"
                    maxlength="512"
                    autocomplete="new-password"
                    :placeholder="form.id ? '' : t('设置密码')"
                  />
                  <AppButton icon :title="t('生成密码')" @click="openGenerator(true)">
                    <AppIcon name="key-generate" size="14" />
                  </AppButton>
                  <AppButton
                    icon
                    :title="formPasswordVisible ? t('隐藏密码') : t('显示密码')"
                    :disabled="!form.id && !form.password"
                    @click="toggleFormPassword"
                  >
                    <AppIcon v-if="formPasswordVisible" name="eye" :size="14" />
                    <AppIcon v-else name="eye-off" size="14" />
                  </AppButton>
                  <AppButton
                    icon
                    :title="t('复制密码')"
                    :disabled="!form.id && !form.password"
                    @click="copyFormPassword"
                  >
                    <AppIcon name="copy" :size="14" />
                  </AppButton>
                </div>
                <div class="field-hint">
                  {{ form.id ? t('留空则保持原密码') : t('密码将使用本机密钥加密存储') }}
                </div>
              </div>

              <div class="field field-wide">
                <label class="field-label">{{ t('URL 地址') }}</label>
                <div class="inline-control">
                  <AppInput v-model="form.url" maxlength="1024" autocomplete="off" placeholder="https://example.com" />
                  <AppButton icon :title="t('打开链接')" :disabled="!form.url" @click="openUrl(form.url)">
                    <AppIcon name="external-link" size="14" />
                  </AppButton>
                  <AppButton icon :title="t('复制')" :disabled="!form.url" @click="copyText(form.url)">
                    <AppIcon name="copy" :size="14" />
                  </AppButton>
                </div>
              </div>

              <div class="field field-wide">
                <label class="field-label">{{ t('标签') }}</label>
                <AppInput v-model="form.tagsText" :placeholder="t('多个标签用逗号分隔')" />
                <div v-if="parsedTags.length" class="entry-tags tag-preview">
                  <span v-for="tag in parsedTags" :key="tag" class="mini-tag">{{ tag }}</span>
                </div>
              </div>

              <div class="field field-wide">
                <label class="field-label">{{ t('备注') }}</label>
                <AppTextarea v-model="form.notes" class="vault-textarea" maxlength="4000" />
              </div>
            </div>
          </div>

          <footer class="vault-modal-footer">
            <AppButton
              v-if="!creating"
              variant="danger"
              size="sm"
              :disabled="saving"
              @click="confirmDeleteEntry(selectedEntry)"
            >
              {{ t('删除') }}
            </AppButton>
            <span class="footer-spacer" />
            <AppButton :disabled="saving" @click="closeEditor">{{ t('取消') }}</AppButton>
            <AppButton variant="primary" :disabled="saving" @click="saveEntry">{{ t('保存') }}</AppButton>
          </footer>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="groupEditorVisible" class="vault-modal-overlay">
        <div class="vault-modal" role="dialog" aria-modal="true">
          <header class="vault-modal-header">
            <div class="vault-modal-heading">
              <h2>{{ groupModalTitle }}</h2>
              <span class="vault-modal-sub">{{ t('上级分组：{name}', { name: groupParentLabel }) }}</span>
            </div>
            <AppButton type="button" icon :title="t('取消')" @click="closeGroupEditor">
              <AppIcon name="close" :size="16" />
            </AppButton>
          </header>

          <div class="vault-modal-body">
            <div class="form-grid">
              <div class="field field-wide">
                <label class="field-label">{{ t('名称') }}</label>
                <AppInput
                  ref="groupNameInput"
                  v-model="groupForm.name"
                  maxlength="60"
                  :placeholder="t('分组名称')"
                  @keyup.enter="saveGroup"
                />
              </div>

              <div class="field field-wide">
                <label class="field-label">{{ t('备注') }}</label>
                <AppTextarea v-model="groupForm.notes" class="vault-textarea" maxlength="4000" />
              </div>
            </div>
          </div>

          <footer class="vault-modal-footer">
            <span class="footer-spacer" />
            <AppButton :disabled="groupSaving" @click="closeGroupEditor">
              {{ t('取消') }}
            </AppButton>
            <AppButton variant="primary" :disabled="groupSaving" @click="saveGroup">{{ t('保存') }}</AppButton>
          </footer>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="contextMenuVisible"
        class="context-backdrop"
        @click="closeGroupContextMenu"
        @contextmenu.prevent="closeGroupContextMenu"
        @wheel.passive="closeGroupContextMenu"
      />
      <div
        v-if="contextMenuVisible"
        v-clamp-viewport
        class="context-menu"
        role="menu"
        :style="{ left: `${contextMenuX}px`, top: `${contextMenuY}px` }"
      >
        <button
          v-if="contextMenuGroup"
          type="button"
          class="context-item"
          role="menuitem"
          @click="handleContextAction('subgroup')"
        >
          <AppIcon name="folder-plus" size="14" />
          {{ t('新建子分组') }}
        </button>
        <button v-else type="button" class="context-item" role="menuitem" @click="handleContextAction('group')">
          <AppIcon name="folder-plus" size="14" />
          {{ t('新建分组') }}
        </button>
        <button type="button" class="context-item" role="menuitem" @click="handleContextAction('entry')">
          <AppIcon name="key" size="14" />
          {{ t('新建密码') }}
        </button>
        <template v-if="contextMenuGroup">
          <div class="context-divider" />
          <button type="button" class="context-item" role="menuitem" @click="handleContextAction('edit')">
            <AppIcon name="edit" size="14" />
            {{ t('编辑分组') }}
          </button>
          <button type="button" class="context-item danger" role="menuitem" @click="handleContextAction('delete')">
            <AppIcon name="trash" :size="14" />
            {{ t('删除分组') }}
          </button>
        </template>
      </div>
    </Teleport>

    <PasswordGeneratorDialog
      :visible="generatorVisible"
      :allow-apply="generatorApply"
      @close="closeGenerator"
      @apply="applyGeneratedPassword"
      @copied="showSuccess(t('已复制到剪贴板'))"
      @copy-failed="showError(t('复制失败'))"
    />
    <MessageDialog
      :visible="confirmVisible"
      type="confirm"
      :title="confirmTitle"
      :message="confirmMessage"
      @confirm="handleConfirm"
      @cancel="closeConfirm"
      @close="closeConfirm"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'PasswordManager' })
import { formatDateTime } from '@/utils/format'
import { PageLayout, MessageDialog, AppButton, AppIcon, AppInput, AppTextarea } from '@/components'
import { t } from '@/i18n'
import { MAX_MASTER_PASSWORD_LENGTH } from '@shared/passwordVault'
import { PasswordGeneratorDialog } from './components/PasswordGeneratorDialog'
import { useVaultManager } from './useVaultManager'

const {
  showSuccess,
  showError,
  groups,
  entries,
  selectedEntryId,
  showAll,
  searchText,
  activeTag,
  sortKey,
  sortDir,
  rootExpanded,
  editorVisible,
  creating,
  saving,
  groupEditorVisible,
  groupSaving,
  groupNameInput,
  contextMenuVisible,
  contextMenuX,
  contextMenuY,
  contextMenuGroup,
  searchInput,
  titleInput,
  formPasswordVisible,
  generatorVisible,
  generatorApply,
  vaultReady,
  vaultInitialized,
  vaultLocked,
  masterInput,
  masterPassword,
  masterConfirm,
  masterError,
  masterBusy,
  confirmVisible,
  confirmTitle,
  confirmMessage,
  form,
  groupForm,
  selectedEntry,
  hasFilter,
  isRootActive,
  isGroupActive,
  treeNodes,
  hasChildGroups,
  isGroupCollapsed,
  toggleGroupExpanded,
  visibleEntries,
  rootCount,
  allTags,
  tagCounts,
  scopeLabel,
  editorGroupName,
  groupModalTitle,
  groupParentLabel,
  parsedTags,
  groupEntryCount,
  toggleSort,
  selectGroup,
  selectAllEntries,
  clearFilters,
  toggleTag,
  submitMasterPassword,
  openCreateEntry,
  openEditEntry,
  closeEditor,
  saveEntry,
  copyFormPassword,
  copyEntryPassword,
  copyText,
  openUrl,
  toggleFormPassword,
  openGenerator,
  closeGenerator,
  applyGeneratedPassword,
  startCreateGroup,
  startEditGroup,
  openGroupContextMenu,
  closeGroupContextMenu,
  handleContextAction,
  closeGroupEditor,
  saveGroup,
  handleConfirm,
  closeConfirm,
  confirmDeleteGroup,
  confirmDeleteEntry
} = useVaultManager()
</script>

<style scoped lang="scss" src="./styles/password-manager.scss"></style>
