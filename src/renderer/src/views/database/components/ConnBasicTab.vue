<template>
  <div class="conn-tab-panel">
    <ConnField v-if="!isSqlite && !isJdbc" label="URL（可选）">
      <div class="conn-url-wrap">
        <AppInput
          v-model="urlText"
          type="text"
          class="input-field-inline"
          :placeholder="urlPlaceholder"
          @input="urlError = false"
          @keydown.enter.prevent="applyUrl"
        />
        <AppButton type="button" icon size="sm" :title="t('解析并填充')" @click="applyUrl">
          <AppIcon name="link" />
        </AppButton>
      </div>
    </ConnField>
    <div v-if="urlError" class="dialog-alert error">{{ t('无法解析连接 URL') }}</div>
    <ConnField label="名称">
      <AppInput
        v-model="connection.name"
        type="text"
        class="input-field-inline"
        :placeholder="t('连接名称，留空则自动生成')"
      />
    </ConnField>
    <ConnField label="类型">
      <button type="button" class="conn-type-button" @click="$emit('change-engine')">
        <EngineLogo :engine="connection.engine" size="xs" />
        <span>{{ engineInfo.label }}</span>
        <AppIcon name="edit" class="conn-type-pencil" />
      </button>
    </ConnField>
    <ConnField label="颜色">
      <div class="conn-color-row">
        <button
          v-for="color in COLOR_OPTIONS"
          :key="color || 'none'"
          type="button"
          :class="['conn-color-swatch', { none: !color, active: connection.color === color }]"
          :style="color ? { '--swatch-color': color } : null"
          :title="color || t('无颜色')"
          @click="connection.color = color"
        />
        <label :class="['conn-color-swatch', 'custom', { active: customColor }]" :title="t('自定义颜色')">
          <AppIcon name="edit" />
          <AppColorPicker v-model="connection.color" class="conn-color-input" />
        </label>
        <span class="conn-color-divider" />
        <span class="conn-inline-label">{{ t('分组') }}</span>
        <AppSelect
          v-model="connection.group"
          class="conn-group-select"
          :options="[{ value: '', label: t('默认') }, ...groups]"
        />
      </div>
    </ConnField>
    <ConnField v-if="isSqlite" label="数据库文件">
      <div class="conn-file-row">
        <AppInput
          v-model="connection.filePath"
          type="text"
          class="input-field-inline"
          :placeholder="t('选择 SQLite 数据库文件')"
        />
        <AppButton type="button" size="sm" @click="browseSqliteFile">
          {{ t('浏览') }}
        </AppButton>
      </div>
    </ConnField>
    <template v-else-if="isJdbc">
      <ConnField label="JDBC URL">
        <AppInput
          v-model="connection.jdbcUrl"
          type="text"
          class="input-field-inline conn-mono-input"
          placeholder="jdbc:mysql://localhost:3306/database"
        />
      </ConnField>
      <ConnField label="驱动类（可选）">
        <AppInput
          v-model="connection.jdbcDriverClass"
          type="text"
          class="input-field-inline conn-mono-input"
          placeholder="com.mysql.cj.jdbc.Driver"
        />
      </ConnField>
      <ConnField label="驱动 JAR" start>
        <div class="conn-field-stack">
          <div v-if="connection.jdbcDriverPaths.length" class="conn-jar-list">
            <div v-for="(jar, index) in connection.jdbcDriverPaths" :key="`${jar}-${index}`" class="conn-jar-item">
              <AppIcon name="file" class="conn-jar-icon" />
              <span class="conn-jar-path" :title="jar">{{ jar }}</span>
              <AppButton type="button" icon size="xs" :title="t('移除')" @click="removeJdbcDriver(index)">
                <AppIcon name="close" />
              </AppButton>
            </div>
          </div>
          <p v-else class="conn-field-hint">{{ t('需要 JRE 8+，请添加数据库厂商提供的 JDBC 驱动 JAR') }}</p>
          <div class="conn-jar-actions">
            <AppButton type="button" size="sm" @click="browseJdbcDrivers">
              <AppIcon name="plus" />
              <span>{{ t('添加驱动 JAR') }}</span>
            </AppButton>
          </div>
        </div>
      </ConnField>
      <ConnField label="用户名">
        <AppInput v-model="connection.user" type="text" class="input-field-inline" :placeholder="t('可选')" />
      </ConnField>
      <ConnField label="密码">
        <div class="conn-password-wrap">
          <AppInput
            v-model="connection.password"
            :type="showPassword ? 'text' : 'password'"
            class="input-field-inline"
          />
          <AppButton
            type="button"
            icon
            size="sm"
            class="conn-password-toggle"
            :title="showPassword ? t('隐藏密码') : t('显示密码')"
            @click="showPassword = !showPassword"
          >
            <AppIcon :name="showPassword ? 'eye-off' : 'eye'" />
          </AppButton>
        </div>
      </ConnField>
      <ConnField>
        <div class="conn-check-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.savePassword" />
            <span>{{ t('保存密码') }}</span>
          </label>
          <span class="conn-info-icon" :title="t('密码将使用本机密钥加密保存')">
            <AppIcon name="info" />
          </span>
        </div>
      </ConnField>
      <ConnField label="连接参数">
        <div class="conn-params-row">
          <span>{{ t('默认') }}</span>
          <button type="button" class="conn-link" @click="$emit('open-advanced')">{{ t('配置...') }}</button>
        </div>
      </ConnField>
    </template>
    <template v-else>
      <ConnField label="主机">
        <div class="conn-inline-pair">
          <AppInput
            v-model="connection.host"
            type="text"
            class="input-field-inline"
            placeholder="localhost"
            @blur="applyDefaultHost"
          />
          <AppInput
            v-model="connection.port"
            type="number"
            class="input-field-inline conn-port"
            :placeholder="String(engineInfo.defaultPort)"
            @blur="applyDefaultPort"
          />
        </div>
      </ConnField>
      <ConnField label="用户名">
        <AppInput
          v-model="connection.user"
          type="text"
          class="input-field-inline"
          :placeholder="engineInfo.defaultUser"
          @blur="applyDefaultUser"
        />
      </ConnField>
      <ConnField label="密码">
        <div class="conn-password-wrap">
          <AppInput
            v-model="connection.password"
            :type="showPassword ? 'text' : 'password'"
            class="input-field-inline"
          />
          <AppButton
            type="button"
            icon
            size="sm"
            class="conn-password-toggle"
            :title="showPassword ? t('隐藏密码') : t('显示密码')"
            @click="showPassword = !showPassword"
          >
            <AppIcon :name="showPassword ? 'eye-off' : 'eye'" />
          </AppButton>
        </div>
      </ConnField>
      <ConnField>
        <div class="conn-check-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.savePassword" />
            <span>{{ t('保存密码') }}</span>
          </label>
          <span class="conn-info-icon" :title="t('密码将使用本机密钥加密保存')">
            <AppIcon name="info" />
          </span>
        </div>
      </ConnField>
      <ConnField label="数据库">
        <AppInput v-model="connection.database" type="text" class="input-field-inline" :placeholder="t('可选')" />
      </ConnField>
      <ConnField v-if="connection.engine === 'postgres'" label="模式（Schema）">
        <AppInput v-model="connection.schema" type="text" class="input-field-inline" placeholder="public" />
      </ConnField>
      <ConnField v-if="connection.engine === 'mysql'" label="数据字符集（只读）" start>
        <div class="conn-charset">
          <AppSelect
            v-model="connection.charset"
            class="conn-charset-select"
            :options="[{ value: '', label: t('默认') }, 'utf8mb4', 'utf8', 'latin1', 'gbk', 'gb2312']"
          />
          <p class="conn-field-hint">{{ t(CHARSET_HINT) }}</p>
        </div>
      </ConnField>
      <ConnField label="连接参数">
        <div class="conn-params-row">
          <span>{{ t('默认') }}</span>
          <button type="button" class="conn-link" @click="$emit('open-advanced')">{{ t('配置...') }}</button>
        </div>
      </ConnField>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { dbSelectJdbcDriverFiles, dbSelectSqliteFile } from '@/ipc'
import { ENGINE_INFO } from '@shared/databaseEngines'
import { parseConnectionUrl } from '../connectionUrl'
import { applyEngineDefaults } from '../connectionDefaults'

import { AppIcon, AppButton, AppInput, AppSelect, AppCheckbox, AppColorPicker } from '@/components'
import EngineLogo from './EngineLogo.vue'
import ConnField from './ConnField.vue'

defineProps({
  groups: { type: Array as any, default: () => [] }
})

defineEmits(['change-engine', 'open-advanced'])

const connection = defineModel<Record<string, any>>({ type: Object as any, required: true })
const urlText = defineModel<string>('urlText', { type: String, default: '' })
const urlError = defineModel<boolean>('urlError', { type: Boolean, default: false })
const showPassword = defineModel<boolean>('showPassword', { type: Boolean, default: false })

const COLOR_OPTIONS = ['', '#22c55e', '#eab308', '#f97316', '#ef4444', '#8b5cf6', '#3b82f6']
const CHARSET_HINT =
  '适用于 latin1 文本列中存放的 GBK/GB18030/BIG5 遗留字节。要求默认或显式 charset=utf8mb4 会话。这不是自动识别：正常西文可能被重新解释；解码失败时保留原文本。'

const engineInfo = computed(() => ENGINE_INFO[connection.value.engine] || ENGINE_INFO.mysql)
const isSqlite = computed(() => engineInfo.value.fileBased === true)
const isJdbc = computed(() => connection.value.engine === 'jdbc')
const customColor = computed(() => Boolean(connection.value.color) && !COLOR_OPTIONS.includes(connection.value.color))
const urlPlaceholder = computed(() =>
  isSqlite.value ? '' : `${connection.value.engine}://user:password@host:port/database`
)

function applyDefaultHost() {
  if (!String(connection.value.host || '').trim()) connection.value.host = 'localhost'
}

function applyDefaultPort() {
  if (!Number(connection.value.port)) connection.value.port = engineInfo.value.defaultPort
}

function applyDefaultUser() {
  if (!String(connection.value.user || '').trim()) connection.value.user = engineInfo.value.defaultUser
}

function applyUrl() {
  const parsed = parseConnectionUrl(urlText.value)
  if (!parsed) {
    urlError.value = true
    return
  }
  urlError.value = false
  const target = connection.value
  const previousEngine = target.engine
  if (parsed.engine !== previousEngine) {
    target.engine = parsed.engine
    applyEngineDefaults(target, previousEngine)
  }
  if (parsed.filePath) target.filePath = parsed.filePath
  if (parsed.host) target.host = parsed.host
  if (parsed.port) target.port = parsed.port
  if (parsed.user) target.user = parsed.user
  if (parsed.password) target.password = parsed.password
  if (parsed.database) {
    target.database = parsed.database
    if (!String(target.name || '').trim()) target.name = parsed.database
  }
}

async function browseSqliteFile() {
  const result = await dbSelectSqliteFile()
  if (result.canceled || !result.filePath) return
  connection.value.filePath = result.filePath
  if (!String(connection.value.name || '').trim()) {
    const fileName = result.filePath.split(/[\\/]/).pop() || ''
    connection.value.name = fileName.replace(/\.(sqlite3?|db3?)$/i, '')
  }
}

async function browseJdbcDrivers() {
  const result = await dbSelectJdbcDriverFiles()
  if (result.canceled || !result.filePaths?.length) return
  const existing = new Set(connection.value.jdbcDriverPaths || [])
  for (const filePath of result.filePaths) existing.add(filePath)
  connection.value.jdbcDriverPaths = [...existing]
}

function removeJdbcDriver(index) {
  connection.value.jdbcDriverPaths = connection.value.jdbcDriverPaths.filter((_, itemIndex) => itemIndex !== index)
}
</script>
