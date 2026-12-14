<template>
  <div class="console-pane">
    <div ref="outputRef" class="console-output">
      <div v-if="!page.console.entries.length" class="console-empty">
        <AppIcon name="code" class="placeholder-icon" />
        <h4>{{ t('Redis 命令行') }}</h4>
        <p>
          {{
            t(
              '输入任意 Redis 命令，支持引号与转义，例如：SET greet "hello world" / HGETALL user:1 / SCAN 0 MATCH user:* COUNT 100'
            )
          }}
        </p>
        <p v-if="page.readOnly" class="readonly-hint">{{ t('当前为只读连接，仅允许白名单内的读命令') }}</p>
      </div>
      <div
        v-for="(entry, index) in page.console.entries"
        :key="index"
        class="console-entry"
        :class="{ error: !entry.ok }"
      >
        <div class="entry-command mono">
          <span class="entry-prompt">{{ prompt }}&gt;</span>
          <span class="entry-text">{{ entry.command }}</span>
        </div>
        <pre class="entry-output mono">{{ entry.output }}</pre>
        <div class="entry-meta">
          <span>{{ entry.ok ? t('耗时 {ms} ms', { ms: entry.elapsedMs }) : t('执行失败') }}</span>
          <span class="toolbar-spacer" />
          <CopyButton size="sm" :text="entry.output" :title="t('复制结果')" />
        </div>
      </div>
    </div>

    <div class="console-quick">
      <span class="quick-label">{{ t('快捷命令') }}</span>
      <button
        v-for="command in quickCommands"
        :key="command"
        type="button"
        class="quick-chip mono"
        :disabled="!page.connected"
        @click="applyQuick(command)"
      >
        {{ command }}
      </button>
    </div>

    <div class="console-input-row">
      <span class="input-prompt mono">{{ prompt }}&gt;</span>
      <AppInput
        v-model="page.console.input"
        mono
        clearable
        :placeholder="t('输入 Redis 命令，回车执行；↑↓ 浏览历史')"
        :disabled="!page.connected || page.console.running"
        @keydown="onKeydown"
      />
      <AppButton
        size="sm"
        variant="primary"
        :disabled="!page.connected || page.console.running || !page.console.input.trim()"
        @click="page.console.execute()"
      >
        <AppIcon name="play" />
        <span>{{ page.console.running ? t('执行中…') : t('执行') }}</span>
      </AppButton>
      <AppButton size="sm" variant="secondary" :disabled="!page.console.entries.length" @click="page.console.clear()">
        {{ t('清空') }}
      </AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, CopyButton } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)
const outputRef = ref(null)

const prompt = computed(() => {
  const connection = page.selectedConnection
  const host = connection?.host || '127.0.0.1'
  const port = connection?.port || 6379
  return `${host}:${port}[${page.activeDb}]`
})

const quickCommands = computed(() => ['PING', 'INFO', 'DBSIZE', `SELECT ${page.activeDb}`, 'SCAN 0 COUNT 100'])

function applyQuick(command) {
  page.console.input = command
}

watch(
  () => page.console.entries.length,
  async () => {
    await nextTick()
    const el = outputRef.value
    if (el) el.scrollTop = el.scrollHeight
  }
)

function onKeydown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    void page.console.execute()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    page.console.previousCommand()
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    page.console.nextCommand()
  }
}
</script>
