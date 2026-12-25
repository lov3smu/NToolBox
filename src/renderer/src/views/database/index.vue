<template>
  <PageLayout tool-path="/database" page-class="database-page">
    <template #actions>
      <div class="header-shortcuts">
        <button type="button" class="shortcut-item" :title="t('新建连接')" @click="showAddConnectionModal">
          <AppIcon name="database-plus" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('新建连接') }}</span>
        </button>
        <button
          type="button"
          class="shortcut-item"
          :title="t('新建查询')"
          @click="createQueryTab(selectedConnection?.name || '', selectedDatabase || '')"
        >
          <AppIcon name="file-text" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('新建查询') }}</span>
        </button>
        <button type="button" class="shortcut-item" :title="t('数据传输')" @click="openDataTransferDialog">
          <AppIcon name="swap-horizontal" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('数据传输') }}</span>
        </button>
        <div class="header-ops" :class="{ open: headerOpsOpen }">
          <button
            type="button"
            class="shortcut-item"
            :class="{ active: headerOpsOpen }"
            :title="t('运维与诊断')"
            aria-haspopup="menu"
            :aria-expanded="headerOpsOpen"
            @click.stop="toggleHeaderOps"
          >
            <AppIcon name="wrench" class="shortcut-icon" />
            <span class="shortcut-text">{{ t('运维') }}</span>
            <AppIcon name="chevron-down" class="shortcut-chevron" />
          </button>
          <div
            v-if="headerOpsOpen"
            ref="headerOpsMenuRef"
            v-clamp-viewport
            class="header-ops-menu"
            role="menu"
            @click.stop
            @keydown="onHeaderOpsMenuKeydown"
          >
            <button
              v-if="engineCapabilities.sessions"
              type="button"
              role="menuitem"
              class="header-ops-item"
              @click="runHeaderAction(openSessionDialog)"
            >
              <AppIcon name="lock" />
              <span>{{ t('会话与锁') }}</span>
            </button>
            <button
              v-if="engineCapabilities.serverStatus"
              type="button"
              role="menuitem"
              class="header-ops-item"
              @click="runHeaderAction(openServerStatusDialog)"
            >
              <AppIcon name="activity" />
              <span>{{ t('实例状态') }}</span>
            </button>
            <button
              v-if="engineCapabilities.health"
              type="button"
              role="menuitem"
              class="header-ops-item"
              @click="runHeaderAction(openHealthDialog)"
            >
              <AppIcon name="database" />
              <span>{{ t('容量与健康检查') }}</span>
            </button>
            <button
              v-if="engineCapabilities.backup"
              type="button"
              role="menuitem"
              class="header-ops-item"
              @click="runHeaderAction(openBackupDialog)"
            >
              <AppIcon name="download" />
              <span>{{ t('定时备份与导出') }}</span>
            </button>
            <button type="button" role="menuitem" class="header-ops-item" @click="runHeaderAction(openOperationLog)">
              <AppIcon name="list" />
              <span>{{ t('数据库操作日志') }}</span>
            </button>
            <template v-if="engineCapabilities.users">
              <div class="header-ops-divider" />
              <button type="button" role="menuitem" class="header-ops-item" @click="runHeaderAction(openUserDialog)">
                <AppIcon name="user" />
                <span>{{ t('用户与权限') }}</span>
              </button>
            </template>
          </div>
        </div>
      </div>
    </template>

    <div class="main-content" :class="{ 'is-compact-rows': compactRows }">
      <ConnectionSidebar />

      <div class="main-panel" :class="{ 'panel-wide': layoutMode === 'three' }">
        <div class="connection-panel">
          <QueryTabBar />

          <ObjectExplorer />

          <QueryWorkspace />
        </div>
      </div>

      <InfoPanel />
    </div>

    <StatusBar />

    <CreateConnectionDialog />

    <EditConnectionDialog />

    <ManageDialog />

    <GroupDialog />

    <ConnectionContextMenu />

    <TabContextMenu />

    <FieldSortMenu />

    <CellFilterMenu />

    <MessageDialogHost />

    <SqlParamsDialog />

    <ImportDialog />

    <ExportDialog />

    <DataTransferDialog />

    <ConnectionTransferDialog />

    <HistoryDialog />

    <UserDialog />

    <SessionDialog />

    <ServerStatusDialog />

    <HealthDialog />

    <SqlAuditDialog />

    <BackupTasksDialog />

    <OperationLogDialog />

    <AiSqlDialog />

    <ExplainDialog />

    <ResultCompareDialog />

    <StructureDialog />

    <TableDesignerDialog />

    <EventDialog />

    <ErDialog />

    <SqlPreviewDialog />

    <CreateTableDialog />

    <SchemaDiffDialog />

    <CellViewerDialog />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Database' })
import { t } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PageLayout, AppIcon } from '@/components'
import { useConfig } from '@/composables'
import { useSendReceiver } from '@/composables/useSendTo'
import { normalizeDatabaseEditorConfig } from '@shared/databaseEditor'
import { parseToolPageDraft } from '@shared/toolLinks'
import { useDatabase } from './useDatabase'
import ConnectionSidebar from './components/ConnectionSidebar.vue'
import QueryTabBar from './components/QueryTabBar.vue'
import ObjectExplorer from './components/ObjectExplorer.vue'
import QueryWorkspace from './components/QueryWorkspace.vue'
import InfoPanel from './components/InfoPanel.vue'
import StatusBar from './components/StatusBar.vue'
import CreateConnectionDialog from './components/CreateConnectionDialog.vue'
import EditConnectionDialog from './components/EditConnectionDialog.vue'
import GroupDialog from './components/GroupDialog.vue'
import ManageDialog from './components/ManageDialog.vue'
import ConnectionContextMenu from './components/ConnectionContextMenu.vue'
import TabContextMenu from './components/TabContextMenu.vue'
import FieldSortMenu from './components/FieldSortMenu.vue'
import CellFilterMenu from './components/CellFilterMenu.vue'
import MessageDialogHost from './components/MessageDialogHost.vue'
import SqlParamsDialog from './components/SqlParamsDialog.vue'
import ImportDialog from './components/ImportDialog.vue'
import ExportDialog from './components/ExportDialog.vue'
import DataTransferDialog from './components/DataTransferDialog.vue'
import ConnectionTransferDialog from './components/ConnectionTransferDialog.vue'
import HistoryDialog from './components/HistoryDialog.vue'
import UserDialog from './components/UserDialog.vue'
import SessionDialog from './components/SessionDialog.vue'
import ServerStatusDialog from './components/ServerStatusDialog.vue'
import HealthDialog from './components/HealthDialog.vue'
import SqlAuditDialog from './components/SqlAuditDialog.vue'
import BackupTasksDialog from './components/BackupTasksDialog.vue'
import OperationLogDialog from './components/OperationLogDialog.vue'
import AiSqlDialog from './components/AiSqlDialog.vue'
import ExplainDialog from './components/ExplainDialog.vue'
import ResultCompareDialog from './components/ResultCompareDialog.vue'
import StructureDialog from './components/StructureDialog.vue'
import TableDesignerDialog from './components/TableDesignerDialog.vue'
import EventDialog from './components/EventDialog.vue'
import ErDialog from './components/ErDialog.vue'
import SqlPreviewDialog from './components/SqlPreviewDialog.vue'
import CreateTableDialog from './components/CreateTableDialog.vue'
import SchemaDiffDialog from './components/SchemaDiffDialog.vue'
import CellViewerDialog from './components/CellViewerDialog.vue'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import './styles/page.css'
import './styles/sidebar.css'
import './styles/menus.css'
import './styles/workspace.css'
import './styles/query.css'
import './styles/results.css'
import './styles/dialogs.css'
import './styles/connection-form.css'
import './styles/advanced.css'
import './styles/status.css'
import './styles/info.css'
import './styles/media.css'

const { config: appConfig } = useConfig()
const databaseStore = useDatabase(appConfig)
provide('database', databaseStore)

const databaseEditor = computed(() => normalizeDatabaseEditorConfig(appConfig.value?.database?.editor))
provide('databaseEditor', databaseEditor)

const compactRows = computed(() => appConfig.value?.database?.row_density === 'compact')

const {
  layoutMode,
  createQueryTab,
  showAddConnectionModal,
  openDraftConnection,
  connectSavedConnection,
  openUserDialog,
  openDataTransferDialog,
  openSessionDialog,
  openServerStatusDialog,
  openHealthDialog,
  openBackupDialog,
  openOperationLog,
  selectedConnection,
  selectedDatabase,
  engineCapabilities
} = databaseStore

const headerOpsOpen = ref(false)
const headerOpsMenuRef = ref(null)

const route = useRoute()
const router = useRouter()

function consumeRouteConnection() {
  const name = typeof route.query.connect === 'string' ? route.query.connect : ''
  if (!name) return
  const query = { ...route.query }
  delete query.connect
  router.replace({ path: route.path, query })
  connectSavedConnection(name)
}

watch(() => route.query.connect, consumeRouteConnection)

function consumeRouteDraft() {
  const raw = typeof route.query.draft === 'string' ? route.query.draft : ''
  if (!raw) return
  const draft = parseToolPageDraft('database', raw)
  const query = { ...route.query }
  delete query.draft
  router.replace({ path: route.path, query })
  if (draft) openDraftConnection(draft)
}

watch(() => route.query.draft, consumeRouteDraft)

useSendReceiver(
  '/database',
  computed(() => Boolean(appConfig.value)),
  (resource) => {
    if (resource.kind !== 'text') return
    createQueryTab(selectedConnection.value?.name || '', selectedDatabase.value || '', {
      name: resource.title || t('SQL 模板'),
      sqlQuery: resource.text
    })
  },
  'sql'
)

function onHeaderOpsOutsideClick(event) {
  if (!event.target?.closest?.('.header-ops')) headerOpsOpen.value = false
}

function onHeaderOpsKeydown(event) {
  if (event.key === 'Escape') headerOpsOpen.value = false
}

async function toggleHeaderOps() {
  headerOpsOpen.value = !headerOpsOpen.value
  if (!headerOpsOpen.value) return
  await nextTick()
  focusFirstMenuItem(headerOpsMenuRef.value)
}

function onHeaderOpsMenuKeydown(event) {
  handleMenuKeydown(event, headerOpsMenuRef.value, () => {
    headerOpsOpen.value = false
  })
}

function runHeaderAction(action) {
  headerOpsOpen.value = false
  action?.()
}

onMounted(() => {
  consumeRouteConnection()
  consumeRouteDraft()
  document.addEventListener('click', onHeaderOpsOutsideClick)
  document.addEventListener('keydown', onHeaderOpsKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onHeaderOpsOutsideClick)
  document.removeEventListener('keydown', onHeaderOpsKeydown)
})
</script>
