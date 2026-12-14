<template>
  <PageLayout tool-path="/cron" page-class="cron-page">
    <template #actions>
      <TabBar v-model="activeTab" :tabs="tabs" :aria-label="t('Cron 字段')" />
    </template>

    <div class="page-body">
      <div class="cron-grid">
        <section class="panel field-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('字段设置') }}</span>
            <span class="panel-hint">{{ getFieldHint(activeTab) }}</span>
          </div>
          <div class="panel-body">
            <div class="type-options">
              <RadioOption
                v-for="option in typeOptions"
                :key="option.key"
                v-model="currentFieldType"
                :name="activeTab + 'Type'"
                :value="option.value"
                variant="pill"
              >
                {{ option.label }}
              </RadioOption>
            </div>

            <div v-if="needsConfig" class="value-config">
              <template v-if="currentFieldType === 'range'">
                <template v-if="activeTab === 'week'">
                  <div class="inline-row">
                    <AppSelect v-model="weekRangeFrom" :options="weekDayOptions" @change="generateExpression" />
                    <span class="range-separator">{{ t('至') }}</span>
                    <AppSelect v-model="weekRangeTo" :options="weekDayOptions" @change="generateExpression" />
                  </div>
                </template>
                <template v-else>
                  <AppInput
                    v-model.number="rangeValues[activeTab].from"
                    type="number"
                    :min="FIELD_CONFIG[activeTab]?.min"
                    :max="FIELD_CONFIG[activeTab]?.max"
                    @input="generateExpression"
                  />
                  <span class="range-separator">{{ t('至') }}</span>
                  <AppInput
                    v-model.number="rangeValues[activeTab].to"
                    type="number"
                    :min="FIELD_CONFIG[activeTab]?.min"
                    :max="FIELD_CONFIG[activeTab]?.max"
                    @input="generateExpression"
                  />
                </template>
              </template>

              <template v-else-if="currentFieldType === 'interval'">
                <span class="interval-label">{{ t('从') }}</span>
                <AppInput
                  v-model.number="intervalValues[activeTab].start"
                  type="number"
                  :min="FIELD_CONFIG[activeTab]?.min"
                  :max="FIELD_CONFIG[activeTab]?.max"
                  @input="generateExpression"
                />
                <span class="interval-label">{{ t('开始，每') }}</span>
                <AppInput
                  v-model.number="intervalValues[activeTab].step"
                  type="number"
                  :min="1"
                  :max="FIELD_CONFIG[activeTab]?.max"
                  @input="generateExpression"
                />
                <span class="interval-label">{{ t('{unit}执行一次', { unit: getFieldTitle(activeTab) }) }}</span>
              </template>

              <template v-else-if="currentFieldType === 'specific'">
                <template v-if="activeTab === 'year'">
                  <AppInput
                    v-model="yearSpecificInput"
                    type="text"
                    class="specific-input"
                    :placeholder="t('例如: 2024,2025,2026')"
                    @input="generateExpression"
                  />
                </template>
                <template v-else-if="activeTab === 'hour'">
                  <div class="hour-grid-container">
                    <div class="time-section">
                      <div class="time-section-title">{{ t('上午') }}</div>
                      <div class="specific-grid hour-grid">
                        <button
                          v-for="n in 12"
                          :key="'am-' + n"
                          type="button"
                          class="specific-item"
                          :class="{ active: specificValues.hour?.includes(n - 1) }"
                          :aria-pressed="specificValues.hour?.includes(n - 1)"
                          @click="toggleSpecific('hour', n - 1)"
                        >
                          {{ (n - 1).toString().padStart(2, '0') }}
                        </button>
                      </div>
                    </div>
                    <div class="time-section">
                      <div class="time-section-title">{{ t('下午') }}</div>
                      <div class="specific-grid hour-grid">
                        <button
                          v-for="n in 12"
                          :key="'pm-' + n"
                          type="button"
                          class="specific-item"
                          :class="{ active: specificValues.hour?.includes(n + 11) }"
                          :aria-pressed="specificValues.hour?.includes(n + 11)"
                          @click="toggleSpecific('hour', n + 11)"
                        >
                          {{ (n + 11).toString().padStart(2, '0') }}
                        </button>
                      </div>
                    </div>
                  </div>
                </template>
                <template v-else>
                  <div
                    class="specific-grid"
                    :class="{
                      'month-grid': activeTab === 'month',
                      'day-grid': activeTab === 'day',
                      'week-grid': activeTab === 'week'
                    }"
                  >
                    <template v-if="activeTab === 'week'">
                      <button
                        v-for="day in weekDays"
                        :key="day.value"
                        type="button"
                        class="specific-item"
                        :class="{ active: specificValues.week?.includes(parseInt(day.value)) }"
                        :aria-pressed="specificValues.week?.includes(parseInt(day.value))"
                        @click="toggleSpecific('week', parseInt(day.value))"
                      >
                        {{ t(day.label) }}
                      </button>
                    </template>
                    <template v-else>
                      <button
                        v-for="n in FIELD_CONFIG[activeTab]?.max - FIELD_CONFIG[activeTab]?.min + 1"
                        :key="n"
                        type="button"
                        class="specific-item"
                        :class="{
                          active: specificValues[activeTab]?.includes(n - 1 + FIELD_CONFIG[activeTab]?.min)
                        }"
                        :aria-pressed="specificValues[activeTab]?.includes(n - 1 + FIELD_CONFIG[activeTab]?.min)"
                        @click="toggleSpecific(activeTab, n - 1 + FIELD_CONFIG[activeTab]?.min)"
                      >
                        {{ activeTab === 'month' ? t(MONTH_NAMES[n]) : n - 1 + FIELD_CONFIG[activeTab]?.min }}
                      </button>
                    </template>
                  </div>
                </template>
              </template>

              <template v-else-if="currentFieldType === 'workDay'">
                <span class="interval-label">{{ t('每月') }}</span>
                <AppInput v-model.number="workDayValue" type="number" min="1" max="31" @input="generateExpression" />
                <span class="interval-label">{{ t('号最近的工作日') }}</span>
              </template>

              <template v-else-if="currentFieldType === 'nth'">
                <div class="inline-row">
                  <span class="interval-label">{{ t('每月第') }}</span>
                  <AppSelect v-model="weekNth" :options="weekNthOptions" @change="generateExpression" />
                  <span class="interval-label">{{ t('个') }}</span>
                  <AppSelect v-model="weekNthDay" :options="weekDayOptions" @change="generateExpression" />
                </div>
              </template>

              <template v-else-if="currentFieldType === 'last'">
                <div class="inline-row">
                  <span class="interval-label">{{ t('每月最后一个') }}</span>
                  <AppSelect v-model="weekLastDay" :options="weekDayOptions" @change="generateExpression" />
                </div>
              </template>
            </div>
            <EmptyState
              v-else
              bordered
              class="config-empty"
              size="sm"
              :description="t('当前规则无需额外参数，表达式已应用通配符')"
            />
          </div>
        </section>

        <section class="panel expression-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('Cron 表达式') }}</span>
            <span class="panel-hint">{{ t('输入后失焦自动解析') }}</span>
          </div>
          <div class="panel-body">
            <div class="expression-row">
              <label class="field-label">{{ t('表达式字段') }}</label>
              <div class="field-tags">
                <span class="field-tag"
                  ><span class="tag-label">{{ t('秒') }}</span
                  >{{ fieldTags.second }}</span
                >
                <span class="field-tag"
                  ><span class="tag-label">{{ t('分') }}</span
                  >{{ fieldTags.minute }}</span
                >
                <span class="field-tag"
                  ><span class="tag-label">{{ t('时') }}</span
                  >{{ fieldTags.hour }}</span
                >
                <span class="field-tag"
                  ><span class="tag-label">{{ t('日') }}</span
                  >{{ fieldTags.day }}</span
                >
                <span class="field-tag"
                  ><span class="tag-label">{{ t('月') }}</span
                  >{{ fieldTags.month }}</span
                >
                <span class="field-tag"
                  ><span class="tag-label">{{ t('周') }}</span
                  >{{ fieldTags.week }}</span
                >
                <span v-if="fieldTags.year" class="field-tag">
                  <span class="tag-label">{{ t('年') }}</span
                  >{{ fieldTags.year }}
                </span>
              </div>
            </div>
            <div class="expression-row">
              <label class="field-label">{{ t('Cron 表达式') }}</label>
              <div class="expression-input-wrapper">
                <AppInput
                  v-model="cronExpression"
                  class="expression-input"
                  mono
                  spellcheck="false"
                  @blur="onExpressionBlur"
                />
                <AppButton @click="parseExpression">{{ t('反解析') }}</AppButton>
                <CopyButton :text="cronExpression" :label="t('复制')" variant="primary" />
              </div>
            </div>
            <div class="expression-desc">{{ expressionDesc }}</div>
          </div>
        </section>

        <section class="panel schedule-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('最近 5 次运行时间') }}</span>
            <span class="panel-hint">{{ t('按当前表达式推算') }}</span>
          </div>
          <div class="panel-body">
            <div class="schedule-list">
              <EmptyState
                v-if="scheduleList.length === 0"
                bordered
                class="schedule-empty"
                size="sm"
                :description="t('请输入表达式查看执行计划')"
              />
              <div v-for="(item, index) in scheduleList" :key="index" class="schedule-item">
                <span class="index">{{ index + 1 }}</span>
                <span class="time">{{ item.time }}</span>
                <span class="remaining">{{ item.remaining }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="panel help-panel">
          <button
            type="button"
            class="panel-header help-toggle"
            :aria-expanded="helpOpen"
            @click="helpOpen = !helpOpen"
          >
            <span class="panel-title">{{ t('使用说明') }}</span>
            <span class="panel-hint">{{ t('Cron 语法速查') }}</span>
            <AppIcon name="chevron-down" class="help-caret" :class="{ open: helpOpen }" />
          </button>
          <div v-show="helpOpen" class="panel-body help-content">
            <p class="help-intro">
              {{ t('Cron 表达式由 6-7 个字段组成，依次表示秒、分钟、小时、天数、月份、星期几和年份（可选）。') }}
            </p>
            <div class="help-grid">
              <div class="help-section">
                <h4>{{ t('字段结构') }}</h4>
                <div class="cron-structure">
                  <pre>{{ cronStructure }}</pre>
                </div>
              </div>
              <div class="help-section">
                <h4>{{ t('特殊字符') }}</h4>
                <ul>
                  <li><code>*</code>{{ t('. 匹配任意值，如分钟字段的 * 表示每分钟执行') }}</li>
                  <li><code>,</code>{{ t('. 分隔多个值，如 1,3,5 表示第 1、3、5 点执行') }}</li>
                  <li><code>-</code>{{ t('. 指定范围，如 10-20 表示从 10 到 20') }}</li>
                  <li><code>/</code>{{ t('. 指定间隔，如 */5 表示每 5 分钟执行一次') }}</li>
                  <li><code>?</code>{{ t('. 仅用于日和周字段，表示不指定（避免冲突）') }}</li>
                  <li><code>L</code>{{ t('. 表示最后，如 L 表示每月最后一天') }}</li>
                  <li><code>W</code>{{ t('. 最近工作日，如 15W 表示每月 15 日最近的工作日') }}</li>
                  <li><code>#</code>{{ t('. 第几个星期几，如 1#3 表示每月第 3 个星期一') }}</li>
                </ul>
              </div>
              <div class="help-section">
                <h4>{{ t('常用示例') }}</h4>
                <ul class="example-list">
                  <li>
                    <code>0 0 12 * * ?</code><span>{{ t('每天中午 12 点执行') }}</span>
                  </li>
                  <li>
                    <code>0 */5 * * * ?</code><span>{{ t('每 5 分钟执行一次') }}</span>
                  </li>
                  <li>
                    <code>0 0 8-18 ? * MON-FRI</code><span>{{ t('周一至周五 8 点到 18 点每小时执行') }}</span>
                  </li>
                  <li>
                    <code>0 0 0 L * ?</code><span>{{ t('每月最后一天执行') }}</span>
                  </li>
                  <li>
                    <code>0 0 0 ? * 1#1</code><span>{{ t('每月第一个星期一执行') }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Cron' })
import {
  PageLayout,
  TabBar,
  RadioOption,
  AppSelect,
  AppIcon,
  AppButton,
  CopyButton,
  EmptyState,
  AppInput
} from '@/components'
import { t } from '@/i18n'
import { useCronFields } from './useCronFields'

const {
  FIELD_CONFIG,
  MONTH_NAMES,
  weekDays,
  weekDayOptions,
  weekNthOptions,
  tabs,
  activeTab,
  currentFieldType,
  typeOptions,
  needsConfig,
  rangeValues,
  intervalValues,
  specificValues,
  workDayValue,
  weekRangeFrom,
  weekRangeTo,
  weekNth,
  weekNthDay,
  weekLastDay,
  yearSpecificInput,
  helpOpen,
  cronExpression,
  expressionDesc,
  scheduleList,
  fieldTags,
  cronStructure,
  getFieldTitle,
  getFieldHint,
  toggleSpecific,
  generateExpression,
  parseExpression,
  onExpressionBlur
} = useCronFields()
</script>

<style scoped lang="scss" src="./styles/cron.scss"></style>
