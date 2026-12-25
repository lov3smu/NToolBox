<template>
  <div class="dashboard-container">
    <header class="dashboard-header">
      <div class="dashboard-heading">
        <span class="dashboard-eyebrow">{{ t('NToolBox 工作台') }}</span>
        <h1>{{ greeting }}</h1>
        <p>{{ t('{date} · {count} 个工具随时可用', { date: dateText, count: tools.length }) }}</p>
      </div>
      <div class="dashboard-header-actions">
        <AppButton type="button" size="sm" @click="openWorkOverview">{{ t('任务总览') }}</AppButton>
        <button type="button" class="dash-search" @click="emit('open-search')">
          <span class="dash-search-icon" v-html="SEARCH_ICON" />
          <span>{{ t('搜索工具') }}</span>
          <kbd>{{ searchShortcut }}</kbd>
        </button>
      </div>
    </header>

    <main ref="mainRef" class="dashboard-main" @scroll.passive="onMainScroll">
      <section class="hero-panel">
        <span class="hero-glow" aria-hidden="true" />
        <div class="hero-top">
          <div class="hero-copy">
            <div class="hero-heading">
              <span class="hero-badge">{{ t('一站式开发工具箱') }}</span>
              <h2>{{ t('常用工具，一个入口就够了') }}</h2>
            </div>
            <p>{{ t('AI 助手、数据库客户端、图床与内容排版，开发日常在一个窗口完成。') }}</p>
            <div class="hero-actions">
              <AppButton type="button" variant="primary" size="sm" @click="navigateTo('/chat')">
                {{ t('打开 AI 助手') }}
              </AppButton>
              <AppButton type="button" size="sm" @click="navigateTo('/database')">
                {{ t('数据库客户端') }}
              </AppButton>
              <AppButton type="button" size="sm" @click="navigateTo('/wechat-formatter')">
                {{ t('开始文章排版') }}
              </AppButton>
              <button
                type="button"
                class="hero-continue"
                :title="t(heroTool.description)"
                @click="navigateTo(heroTool.path)"
              >
                <span class="hero-continue-label">{{ recentTools.length ? t('继续上次使用') : t('推荐上手') }}</span>
                <span class="hero-continue-name">{{ t(heroTool.name) }}</span>
                <span class="hero-continue-arrow" v-html="ARROW_ICON" />
              </button>
            </div>
          </div>
          <div class="hero-stats">
            <button
              v-for="stat in stats"
              :key="stat.key"
              type="button"
              class="hero-stat"
              :class="stat.tone"
              :title="`${stat.actionLabel} · ${stat.hint}`"
              :aria-label="stat.actionLabel"
              @click="stat.action()"
            >
              <span class="hero-stat-icon" v-html="stat.icon" />
              <span class="hero-stat-value">{{ stat.value }}</span>
              <span class="hero-stat-label">{{ stat.label }}</span>
            </button>
          </div>
        </div>
        <div class="hero-ask-block">
          <form class="hero-ask" @submit.prevent="submitAsk">
            <span class="hero-ask-icon" aria-hidden="true" v-html="SPARK_ICON" />
            <AppInput
              v-model="askText"
              class="hero-ask-input"
              plain
              type="text"
              :placeholder="t('向 AI 描述任务，回车直达 AI 助手')"
              :aria-label="t('向 AI 提问')"
            />
            <button type="submit" class="hero-ask-send" :disabled="!askText.trim()" :aria-label="t('发送到 AI 助手')">
              <span v-html="SEND_ICON" />
            </button>
          </form>
          <div class="hero-ask-chips">
            <span class="hero-ask-hint">{{ t('试试') }}</span>
            <button
              v-for="chip in ASK_CHIPS"
              :key="chip.label"
              type="button"
              class="hero-ask-chip"
              @click="askAi(t(chip.prompt))"
            >
              {{ t(chip.label) }}
            </button>
          </div>
        </div>
      </section>

      <section class="picks-section">
        <div class="section-head">
          <h2>{{ t('精选工具') }}</h2>
          <span class="section-meta">{{ t('创作、调试与素材管理，一步直达') }}</span>
        </div>
        <div class="picks-grid">
          <button v-for="tool in picks" :key="tool.path" type="button" class="pick-card" @click="navigateTo(tool.path)">
            <span class="pick-icon" v-html="tool.icon" />
            <span class="pick-body">
              <span class="pick-name">{{ t(tool.name) }}</span>
              <span class="pick-desc">{{ t(tool.description) }}</span>
            </span>
            <span class="pick-arrow" v-html="ARROW_ICON" />
          </button>
        </div>
      </section>

      <section class="recent-section">
        <div class="section-head">
          <h2>{{ t('最近使用') }}</h2>
          <span class="section-count">{{ recentTools.length }}</span>
          <span class="section-meta">{{ t('最多保留 {count} 个', { count: recentLimit }) }}</span>
        </div>
        <div v-if="recentTools.length" class="recent-grid">
          <button
            v-for="tool in recentTools"
            :key="tool.path"
            type="button"
            class="recent-card"
            @click="navigateTo(tool.path)"
          >
            <span class="recent-icon" v-html="tool.icon" />
            <span class="recent-info">
              <span class="recent-name">{{ t(tool.name) }}</span>
              <span class="recent-desc">{{ t(tool.description) }}</span>
            </span>
            <kbd v-if="toolShortcut(tool)" class="tool-kbd">{{ toolShortcut(tool) }}</kbd>
          </button>
        </div>
        <div v-else class="recent-empty">
          <span class="recent-empty-icon"><AppIcon name="search" /></span>
          <span class="recent-empty-text">
            {{ t('暂无最近使用记录') }}
            <span class="recent-empty-hint">{{ t('从下方选择一个工具开始使用吧') }}</span>
          </span>
          <AppButton type="button" size="sm" @click="emit('open-search')">{{ t('搜索工具') }}</AppButton>
        </div>
      </section>

      <nav v-if="toolGroups.length > 1" class="group-nav">
        <button
          v-for="(group, index) in toolGroups"
          :key="String(group.key)"
          type="button"
          class="group-chip"
          :class="[`tone-${group.tone}`, { active: activeGroup === index }]"
          @click="scrollToGroup(index)"
        >
          <span class="group-chip-dot" aria-hidden="true" />
          <span class="group-chip-name">{{ group.title }}</span>
          <span class="group-chip-count">{{ group.tools.length }}</span>
        </button>
      </nav>

      <section
        v-for="(group, index) in toolGroups"
        :id="groupAnchorId(index)"
        :key="String(group.key)"
        :ref="(el) => setGroupSection(index, el)"
        class="tools-section"
        :class="`tone-${group.tone}`"
      >
        <div class="section-head group-head">
          <span class="group-bar" aria-hidden="true" />
          <h2>{{ group.title }}</h2>
          <span class="section-count">{{ group.tools.length }}</span>
          <span class="section-meta">{{ group.description }}</span>
        </div>
        <div class="tools-grid">
          <button
            v-for="tool in group.tools"
            :key="tool.path"
            type="button"
            class="tool-card"
            @click="navigateTo(tool.path)"
          >
            <div class="tool-icon" v-html="tool.icon" />
            <div class="tool-info">
              <div class="tool-name">
                {{ t(tool.name) }}
              </div>
              <div class="tool-desc">
                {{ t(tool.description) }}
              </div>
            </div>
            <kbd v-if="toolShortcut(tool)" class="tool-kbd">{{ toolShortcut(tool) }}</kbd>
          </button>
        </div>
      </section>
    </main>

    <footer class="dashboard-footer">
      <span class="footer-brand">
        <span class="footer-dot" />
        NToolBox v{{ version }} · {{ platformLabel }}
      </span>
      <span class="footer-meta">{{
        t('{count} 个工具 · {shortcut} 搜索 · Esc 关闭弹窗', { count: tools.length, shortcut: searchShortcut })
      }}</span>
      <span class="footer-meta">{{ new Date().getFullYear() }}</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'Dashboard' })
import { ref } from 'vue'
import { AppButton, AppIcon, AppInput } from '@/components'
import { t } from '@/i18n'
import { useWorkOverview } from '@/composables'
import { groupAnchorId } from './dashboardGroups'
import { ARROW_ICON, SEARCH_ICON, SEND_ICON, SPARK_ICON } from './dashboardIcons'
import { useDashboardData } from './useDashboardData'
import { useDashboardGroups } from './useDashboardGroups'
import { useDashboardMeta } from './useDashboardMeta'
import { useDashboardStats } from './useDashboardStats'
import { useDashboardTools } from './useDashboardTools'

const emit = defineEmits(['open-search'])
const { openWorkOverview } = useWorkOverview()

const ASK_CHIPS = [
  { label: '解释报错', prompt: '帮我解释这段报错，并给出修复建议：' },
  { label: '写个正则', prompt: '帮我写一个正则表达式：' },
  { label: '生成 SQL', prompt: '帮我生成一段 SQL 脚本：' },
  { label: '代码审查', prompt: '请审查这段代码，指出潜在问题并给出改进建议：' }
]

const { config, version, skills, recentTools, recentLimit, heroTool } = useDashboardData()
const { tools, picks, toolGroups, toolShortcut, navigateTo, askAi } = useDashboardTools(config)
const { greeting, dateText, platformLabel, searchShortcut } = useDashboardMeta(config)
const { stats } = useDashboardStats({ config, skills, tools, toolGroups, emit })
const { mainRef, activeGroup, setGroupSection, onMainScroll, scrollToGroup } = useDashboardGroups()

const askText = ref('')

function submitAsk() {
  const text = askText.value.trim()
  if (!text) return
  askText.value = ''
  askAi(text)
}
</script>

<style scoped lang="scss" src="./styles/dashboard.scss"></style>
