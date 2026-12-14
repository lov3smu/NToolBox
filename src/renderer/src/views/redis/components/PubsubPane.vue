<template>
  <div class="pubsub-pane">
    <div class="pubsub-top">
      <section class="pubsub-card">
        <header class="card-header">
          <h4>{{ t('订阅') }}</h4>
          <span v-if="page.pubsub.channels.length + page.pubsub.patterns.length" class="card-badge">
            {{ page.pubsub.channels.length + page.pubsub.patterns.length }}
          </span>
        </header>
        <div class="card-body">
          <div class="subscribe-row">
            <AppInput
              v-model="subChannel"
              mono
              :placeholder="t('频道名或模式，如 news.*')"
              :disabled="!page.connected"
              @keydown.enter="doSubscribe(false)"
            />
            <AppButton
              size="sm"
              variant="primary"
              :disabled="!page.connected || !subChannel.trim()"
              @click="doSubscribe(false)"
            >
              {{ t('订阅频道') }}
            </AppButton>
            <AppButton
              size="sm"
              variant="secondary"
              :disabled="!page.connected || !subChannel.trim()"
              @click="doSubscribe(true)"
            >
              {{ t('订阅模式') }}
            </AppButton>
          </div>
          <div v-if="!page.pubsub.channels.length && !page.pubsub.patterns.length" class="subscribe-empty">
            {{ t('尚未订阅任何频道') }}
          </div>
          <div v-else class="subscription-chips">
            <span v-for="item in page.pubsub.channels" :key="`c:${item}`" class="subscription-chip">
              <AppIcon name="message-square" />
              <span class="mono">{{ item }}</span>
              <button type="button" class="chip-remove" :title="t('取消订阅')" @click="doUnsubscribe(item, false)">
                <AppIcon name="close" />
              </button>
            </span>
            <span v-for="item in page.pubsub.patterns" :key="`p:${item}`" class="subscription-chip pattern">
              <AppIcon name="filter" />
              <span class="mono">{{ item }}</span>
              <button type="button" class="chip-remove" :title="t('取消订阅')" @click="doUnsubscribe(item, true)">
                <AppIcon name="close" />
              </button>
            </span>
          </div>
        </div>
      </section>

      <section class="pubsub-card">
        <header class="card-header">
          <h4>{{ t('发布') }}</h4>
        </header>
        <div class="card-body">
          <div class="publish-fields">
            <AppInput v-model="pubChannel" mono :placeholder="t('目标频道')" :disabled="!page.connected" />
            <AppInput
              v-model="pubMessage"
              mono
              :placeholder="t('消息内容')"
              :disabled="!page.connected"
              @keydown.enter="doPublish"
            />
            <AppButton
              size="sm"
              variant="primary"
              :disabled="!page.connected || !pubChannel.trim() || page.readOnly"
              @click="doPublish"
            >
              <AppIcon name="zap" />
              <span>{{ t('发布消息') }}</span>
            </AppButton>
          </div>
          <p class="card-hint">{{ t('发布使用共享连接，订阅消息来自独立副本连接，互不阻塞') }}</p>
        </div>
      </section>
    </div>

    <section class="pubsub-log">
      <header class="card-header">
        <h4>{{ t('消息流') }}</h4>
        <span class="card-badge">{{ page.pubsub.visibleMessages.length }}</span>
        <div class="toolbar-spacer" />
        <label class="auto-scroll">
          <AppSwitch v-model="page.pubsub.autoScroll" />
          <span>{{ t('自动滚动') }}</span>
        </label>
        <AppButton
          size="sm"
          variant="secondary"
          :disabled="!page.pubsub.visibleMessages.length"
          @click="page.pubsub.clearMessages()"
        >
          {{ t('清空') }}
        </AppButton>
      </header>
      <div ref="logRef" class="log-list">
        <div v-if="!page.pubsub.visibleMessages.length" class="log-empty">{{ t('等待消息…') }}</div>
        <div v-for="(msg, index) in page.pubsub.visibleMessages" :key="index" class="log-row">
          <span class="log-time">{{ formatTime(msg.at) }}</span>
          <span class="log-channel mono">
            {{ msg.channel }}
            <em v-if="msg.pattern">({{ msg.pattern }})</em>
          </span>
          <span class="log-message mono">{{ msg.message }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { inject, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, AppSwitch } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)

const subChannel = ref('')
const pubChannel = ref('')
const pubMessage = ref('')
const logRef = ref(null)

async function doSubscribe(pattern) {
  await page.pubsub.subscribe(pattern, subChannel.value.trim())
  subChannel.value = ''
}

function doUnsubscribe(channel, pattern) {
  void page.pubsub.unsubscribe({ name: page.selectedName, channel, pattern })
}

function doPublish() {
  void page.pubsub.publish(pubChannel.value.trim(), pubMessage.value)
}

function formatTime(at) {
  const date = new Date(Number(at) || Date.now())
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
}

watch(
  () => page.pubsub.visibleMessages.length,
  async () => {
    if (!page.pubsub.autoScroll) return
    await nextTick()
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  }
)
</script>
