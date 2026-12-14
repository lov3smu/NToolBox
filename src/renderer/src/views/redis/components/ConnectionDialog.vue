<template>
  <div
    v-if="page.showDialog"
    v-modal-shell="{ onClose: page.connectionsApi.closeDialog, closeOnOutside: false }"
    class="redis-dialog-overlay"
  >
    <div class="redis-dialog connection-dialog">
      <header class="redis-dialog-header">
        <h3>{{ page.editingName ? t('编辑连接') : t('新建连接') }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="page.connectionsApi.closeDialog()">
          <AppIcon name="close" />
        </AppButton>
      </header>

      <div class="redis-dialog-body">
        <section class="form-section">
          <h4 class="form-section-title">{{ t('基本信息') }}</h4>
          <div class="form-grid">
            <div class="form-field">
              <span class="form-label">{{ t('连接名称') }}</span>
              <AppInput
                v-model="page.draft.name"
                :placeholder="`${page.draft.host}:${page.draft.port}`"
                :disabled="page.busy"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('分组') }}</span>
              <AppInput v-model="page.draft.group" :placeholder="t('可选')" :disabled="page.busy" />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('主机') }}</span>
              <AppInput v-model="page.draft.host" mono :disabled="page.busy" />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('端口') }}</span>
              <AppInput
                :model-value="String(page.draft.port)"
                type="number"
                min="1"
                max="65535"
                mono
                :disabled="page.busy"
                @update:model-value="page.draft.port = Number($event) || page.draft.port"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('用户名') }}</span>
              <AppInput
                v-model="page.draft.username"
                autocomplete="off"
                :placeholder="t('可选，ACL 用户')"
                :disabled="page.busy"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('密码') }}</span>
              <AppInput
                v-model="page.draft.password"
                type="password"
                autocomplete="new-password"
                :disabled="page.busy"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('默认数据库') }}</span>
              <AppSelect
                :model-value="String(page.draft.db)"
                :options="dbOptions"
                :disabled="page.busy"
                @update:model-value="page.draft.db = Number($event)"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('连接超时（秒）') }}</span>
              <AppSelect
                :model-value="String(page.draft.connectTimeout)"
                :options="timeoutOptions"
                :disabled="page.busy"
                @update:model-value="page.draft.connectTimeout = Number($event)"
              />
            </div>
          </div>
        </section>

        <section class="form-section">
          <h4 class="form-section-title">{{ t('选项') }}</h4>
          <div class="form-switches">
            <label class="switch-field">
              <AppSwitch v-model="page.draft.savePassword" :disabled="page.busy" />
              <span>{{ t('保存密码') }}</span>
            </label>
            <label class="switch-field">
              <AppSwitch v-model="page.draft.readOnly" :disabled="page.busy" />
              <span>{{ t('只读模式') }}</span>
              <em class="switch-hint">{{ t('只读连接会拒绝所有写命令') }}</em>
            </label>
            <label class="switch-field">
              <AppSwitch v-model="page.draft.autoConnect" :disabled="page.busy" />
              <span>{{ t('打开页面时自动连接') }}</span>
            </label>
          </div>
        </section>

        <section class="form-section">
          <h4 class="form-section-title">
            <span>{{ t('TLS 加密') }}</span>
            <AppSwitch v-model="page.draft.tls.enabled" :disabled="page.busy" />
          </h4>
          <div v-if="page.draft.tls.enabled" class="form-switches">
            <label class="switch-field">
              <AppSwitch v-model="page.draft.tls.verify" :disabled="page.busy" />
              <span>{{ t('校验服务端证书') }}</span>
              <em class="switch-hint">{{ t('自签名证书可关闭校验') }}</em>
            </label>
          </div>
        </section>

        <section class="form-section">
          <h4 class="form-section-title">
            <span>{{ t('SSH 隧道') }}</span>
            <AppSwitch v-model="page.draft.ssh.enabled" :disabled="page.busy" />
          </h4>
          <div v-if="page.draft.ssh.enabled" class="form-grid">
            <div class="form-field">
              <span class="form-label">{{ t('SSH 主机') }}</span>
              <AppInput v-model="page.draft.ssh.host" mono :disabled="page.busy" />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('SSH 端口') }}</span>
              <AppInput
                :model-value="String(page.draft.ssh.port)"
                type="number"
                min="1"
                max="65535"
                mono
                :disabled="page.busy"
                @update:model-value="page.draft.ssh.port = Number($event) || page.draft.ssh.port"
              />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('SSH 用户名') }}</span>
              <AppInput v-model="page.draft.ssh.user" autocomplete="off" :disabled="page.busy" />
            </div>
            <div class="form-field">
              <span class="form-label">{{ t('私钥路径') }}</span>
              <AppInput
                v-model="page.draft.ssh.keyPath"
                mono
                :placeholder="t('留空使用默认密钥')"
                :disabled="page.busy"
              />
            </div>
          </div>
        </section>
      </div>

      <footer class="redis-dialog-footer">
        <AppButton variant="secondary" :disabled="page.busy" @click="page.connectionsApi.testDraft()">
          <AppIcon name="zap" />
          <span>{{ t('测试连接') }}</span>
        </AppButton>
        <div class="footer-spacer" />
        <AppButton variant="secondary" :disabled="page.busy" @click="page.connectionsApi.closeDialog()">
          {{ t('取消') }}
        </AppButton>
        <AppButton variant="secondary" :disabled="page.busy" @click="page.connectionsApi.saveConnection()">
          {{ t('保存') }}
        </AppButton>
        <AppButton
          variant="primary"
          :disabled="page.busy"
          @click="page.connectionsApi.saveConnection({ connect: true })"
        >
          {{ t('保存并连接') }}
        </AppButton>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, AppSelect, AppSwitch } from '@/components'
import { REDIS_CONNECT_TIMEOUTS } from '@shared/redisClient'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)

const dbOptions = computed(() =>
  Array.from({ length: 16 }, (_, index) => ({ value: String(index), label: String(index) }))
)
const timeoutOptions = computed(() =>
  REDIS_CONNECT_TIMEOUTS.map((seconds) => ({ value: String(seconds), label: String(seconds) }))
)
</script>
