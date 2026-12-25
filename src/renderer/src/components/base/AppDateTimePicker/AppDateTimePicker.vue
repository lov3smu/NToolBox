<template>
  <span
    ref="rootRef"
    v-bind="$attrs"
    :class="[$style.appDateTime, { [$style.isOpen]: open, [$style.isInvalid]: invalid }]"
  >
    <div
      :class="[$style.trigger, $style[styleKey('is', sizeClass)]]"
      role="button"
      :tabindex="disabled ? -1 : 0"
      :aria-disabled="disabled || undefined"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="toggle"
      @keydown.enter.prevent="toggle"
      @keydown.space.prevent="toggle"
    >
      <AppIcon :name="mode === 'time' ? 'clock' : 'calendar'" :size="iconSize" :class="$style.icon" />
      <span :class="[$style.display, { [$style.placeholder]: !displayValue }]">
        {{ displayValue || placeholderText }}
      </span>
      <button
        v-if="clearable && modelValue && !disabled"
        type="button"
        :class="$style.clear"
        :title="t('清除')"
        :aria-label="t('清除')"
        @click.stop="clear"
      >
        <AppIcon name="close" :size="iconSize" />
      </button>
      <AppIcon v-else name="chevron-down" :size="iconSize" :class="$style.chevron" />
    </div>

    <Teleport to="body">
      <Transition name="date-picker-pop">
        <div
          v-if="open"
          ref="panelRef"
          tabindex="-1"
          :class="$style.panel"
          :style="panelStyle"
          role="dialog"
          :aria-label="placeholderText"
          data-floating-layer
        >
          <template v-if="mode !== 'time'">
            <div :class="$style.calendarHeader">
              <button type="button" :class="$style.navButton" :aria-label="t('上个月')" @click="shiftMonth(-1)">
                <AppIcon name="chevron-left" :size="16" />
              </button>
              <span :class="$style.monthLabel">{{ monthLabel }}</span>
              <button type="button" :class="$style.navButton" :aria-label="t('下个月')" @click="shiftMonth(1)">
                <AppIcon name="chevron-right" :size="16" />
              </button>
            </div>

            <div :class="$style.weekdays">
              <span v-for="label in weekdayLabels" :key="label" :class="$style.weekday">{{ label }}</span>
            </div>

            <div :class="$style.days">
              <button
                v-for="cell in cells"
                :key="cell.key"
                :data-date="cell.key"
                :aria-label="cell.key"
                type="button"
                :class="[
                  $style.day,
                  { [$style.isMuted]: !cell.inMonth, [$style.isSelected]: cell.selected, [$style.isToday]: cell.today }
                ]"
                :disabled="cell.disabled"
                @click="selectDay(cell)"
              >
                {{ cell.day }}
              </button>
            </div>
          </template>

          <div v-if="mode !== 'date'" :class="$style.timeSection">
            <div :class="$style.timeHeader">{{ t('时间') }}</div>
            <div :class="[$style.timeColumns, { [$style.withSeconds]: seconds }]">
              <div :class="$style.timeColumn">
                <button
                  v-for="hour in hourOptions"
                  :key="hour"
                  :data-hour="hour"
                  :aria-label="hour"
                  :disabled="isTimeDisabled(Number(hour), Number(draftMinute))"
                  type="button"
                  :class="[$style.timeOption, { [$style.isSelected]: hour === draftHour }]"
                  @click="selectHour(hour)"
                >
                  {{ hour }}
                </button>
              </div>
              <span :class="$style.timeSeparator">:</span>
              <div :class="$style.timeColumn">
                <button
                  v-for="minute in minuteOptions"
                  :key="minute"
                  :data-minute="minute"
                  :aria-label="minute"
                  :disabled="isTimeDisabled(Number(draftHour), Number(minute))"
                  type="button"
                  :class="[$style.timeOption, { [$style.isSelected]: minute === draftMinute }]"
                  @click="selectMinute(minute)"
                >
                  {{ minute }}
                </button>
              </div>
              <template v-if="seconds">
                <span :class="$style.timeSeparator">:</span>
                <div :class="$style.timeColumn">
                  <button
                    v-for="second in secondOptions"
                    :key="second"
                    :data-second="second"
                    :aria-label="second"
                    :disabled="isTimeDisabled(Number(draftHour), Number(draftMinute), Number(second))"
                    type="button"
                    :class="[$style.timeOption, { [$style.isSelected]: second === draftSecond }]"
                    @click="selectSecond(second)"
                  >
                    {{ second }}
                  </button>
                </div>
              </template>
            </div>
          </div>

          <div :class="$style.footer">
            <button v-if="clearable" type="button" :class="$style.footerButton" @click="clear">{{ t('清除') }}</button>
            <button type="button" :class="$style.footerButton" :disabled="nowDisabled" @click="setNow">
              {{ mode === 'time' ? t('现在') : t('今天') }}
            </button>
            <span :class="$style.footerSpacer" />
            <button type="button" :class="[$style.footerButton, $style.primary]" @click="confirm">
              {{ t('确定') }}
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { COMPONENT_ICON_SIZES, normalizeComponentSize } from '@/constants/ui'
import { styleKey } from '@/utils/css'
import type { AppDateTimePickerEmits, AppDateTimePickerProps } from './types'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { getLocale, t } from '@/i18n'
import {
  WEEKDAY_LABELS,
  formatDateValue,
  formatDisplay,
  formatModelValue,
  formatTimeValue,
  isValueInRange,
  monthCells,
  pad2,
  parseValue,
  type CalendarCell,
  type DateTimeParts
} from './dateTime'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<AppDateTimePickerProps>(), {
  modelValue: '',
  mode: 'date',
  size: 'md',
  placeholder: '',
  min: '',
  max: '',
  minuteStep: 1,
  seconds: false,
  secondStep: 1,
  disabled: false,
  clearable: true,
  invalid: false
})

const emit = defineEmits<AppDateTimePickerEmits>()

const rootRef = ref(null)
const panelRef = ref(null)
const open = ref(false)
const panelStyle = ref({})
const draftDate = ref(new Date())
const draftHour = ref('00')
const draftMinute = ref('00')
const draftSecond = ref('00')
const cursor = ref({ year: new Date().getFullYear(), month: new Date().getMonth() })
let previousFocus = null
let lastEmitted = props.modelValue || ''
let panelGeneration = 0

const sizeClass = computed(() => normalizeComponentSize(props.size))
const iconSize = computed(() => COMPONENT_ICON_SIZES[sizeClass.value])
const displayValue = computed(() => formatDisplay(props.modelValue, props.mode, props.seconds))
const placeholderText = computed(
  () =>
    props.placeholder ||
    t(props.mode === 'time' ? '选择时间' : props.mode === 'datetime' ? '选择日期和时间' : '选择日期')
)
const selectedDate = computed(() => parseValue(props.modelValue, props.mode)?.date || null)
const cells = computed(() =>
  monthCells(cursor.value.year, cursor.value.month, selectedDate.value, props.min, props.max)
)
const monthLabel = computed(() => `${cursor.value.year}-${pad2(cursor.value.month + 1)}`)
const weekdayLabels = computed(() =>
  getLocale() === 'en-US' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : WEEKDAY_LABELS
)
const hourOptions = computed(() => Array.from({ length: 24 }, (_, index) => pad2(index)))
const minuteStep = computed(() => {
  const step = Number(props.minuteStep)
  return Number.isFinite(step) && step >= 1 ? Math.min(30, Math.floor(step)) : 1
})
const minuteOptions = computed(() =>
  Array.from({ length: Math.floor(59 / minuteStep.value) + 1 }, (_, index) => pad2(index * minuteStep.value))
)
const secondStep = computed(() => {
  const step = Number(props.secondStep)
  return Number.isFinite(step) && step >= 1 ? Math.min(30, Math.floor(step)) : 1
})
const secondOptions = computed(() =>
  Array.from({ length: Math.floor(59 / secondStep.value) + 1 }, (_, index) => pad2(index * secondStep.value))
)

function parsedOrNow(): DateTimeParts {
  const parsed = parseValue(props.modelValue, props.mode)
  if (parsed) return parsed
  const now = new Date()
  return { date: now, hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds() }
}

function syncDraft(): void {
  lastEmitted = props.modelValue || ''
  const parsed = parsedOrNow()
  draftDate.value = parsed.date
  draftHour.value = pad2(parsed.hour)
  draftMinute.value = pad2(parsed.minute)
  draftSecond.value = pad2(parsed.second)
  cursor.value = { year: parsed.date.getFullYear(), month: parsed.date.getMonth() }
}

function focus(): void {
  rootRef.value?.querySelector('[role="button"]')?.focus?.()
}

function toggle(): void {
  if (props.disabled) return
  if (open.value) close()
  else openPanel()
}

function openPanel(): void {
  syncDraft()
  const generation = ++panelGeneration
  open.value = true
  previousFocus = document.activeElement
  nextTick(() => {
    if (!open.value || generation !== panelGeneration) return
    positionPanel()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', positionPanel)
    window.addEventListener('keydown', onWindowKeydown, true)
    panelRef.value?.focus?.()
  })
}

function close(): void {
  panelGeneration += 1
  open.value = false
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('resize', positionPanel)
  window.removeEventListener('keydown', onWindowKeydown, true)
  previousFocus?.focus?.()
  previousFocus = null
}

function positionPanel(): void {
  if (!open.value || !rootRef.value) return
  const rect = rootRef.value.getBoundingClientRect()
  const width = props.mode === 'time' ? (props.seconds ? 270 : 220) : 292
  const height = props.mode === 'time' ? 310 : 390
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
  const below = rect.bottom + 6
  const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - height - 6)
  panelStyle.value = { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${width}px` }
}

function onPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (!target) return
  if (rootRef.value?.contains(target) || panelRef.value?.contains(target)) return
  close()
}

function onWindowKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function boundValue(value: string, end = false): string {
  if (!value) return ''
  if (props.mode === 'datetime' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return `${value}T${end ? (props.seconds ? '23:59:59' : '23:59') : '00:00:00'}`
  return value
}

function timeValue(hour: number, minute: number, second = Number(draftSecond.value)): string {
  return formatModelValue({ date: draftDate.value, hour, minute, second }, props.mode, props.seconds)
}

function isTimeDisabled(hour: number, minute: number, second = Number(draftSecond.value)): boolean {
  return !isValueInRange(timeValue(hour, minute, second), boundValue(props.min), boundValue(props.max, true))
}

const nowValue = computed(() => {
  const now = new Date()
  return formatModelValue(
    { date: now, hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds() },
    props.mode,
    props.seconds
  )
})
const nowDisabled = computed(() => !isValueInRange(nowValue.value, boundValue(props.min), boundValue(props.max, true)))

function shiftMonth(delta: number): void {
  const next = new Date(cursor.value.year, cursor.value.month + delta, 1)
  cursor.value = { year: next.getFullYear(), month: next.getMonth() }
}

function selectDay(cell: CalendarCell): void {
  if (cell.disabled) return
  draftDate.value = cell.date
  if (props.mode === 'date') {
    emitValue(formatDateValue(cell.date))
    close()
    return
  }
  emitValue(
    formatModelValue(
      {
        date: cell.date,
        hour: Number(draftHour.value),
        minute: Number(draftMinute.value),
        second: Number(draftSecond.value)
      },
      props.mode,
      props.seconds
    )
  )
}

function selectHour(value: string): void {
  draftHour.value = value
  emitDraft()
}

function selectMinute(value: string): void {
  draftMinute.value = value
  emitDraft()
}

function selectSecond(value: string): void {
  draftSecond.value = value
  emitDraft()
}

function emitDraft(): void {
  emitValue(
    formatModelValue(
      {
        date: draftDate.value,
        hour: Number(draftHour.value),
        minute: Number(draftMinute.value),
        second: Number(draftSecond.value)
      },
      props.mode,
      props.seconds
    )
  )
}

function emitValue(value: string): void {
  if (value === lastEmitted) return
  lastEmitted = value
  emit('update:modelValue', value)
  emit('change', value)
}

function setNow(): void {
  if (nowDisabled.value) return
  const now = new Date()
  draftDate.value = now
  cursor.value = { year: now.getFullYear(), month: now.getMonth() }
  draftHour.value = pad2(now.getHours())
  draftMinute.value = pad2(now.getMinutes())
  draftSecond.value = pad2(now.getSeconds())
  if (props.mode === 'time')
    emitValue(formatTimeValue(now.getHours(), now.getMinutes(), now.getSeconds(), props.seconds))
  else
    emitValue(
      formatModelValue(
        { date: now, hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds() },
        props.mode,
        props.seconds
      )
    )
  close()
}

function clear(): void {
  emitValue('')
  emit('clear')
  close()
}

function confirm(): void {
  const value = formatModelValue(
    {
      date: draftDate.value,
      hour: Number(draftHour.value),
      minute: Number(draftMinute.value),
      second: Number(draftSecond.value)
    },
    props.mode,
    props.seconds
  )
  if (!isValueInRange(value, boundValue(props.min), boundValue(props.max, true))) return
  emitDraft()
  close()
}

defineExpose({ focus })

onBeforeUnmount(() => {
  panelGeneration += 1
  open.value = false
  previousFocus = null
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('resize', positionPanel)
  window.removeEventListener('keydown', onWindowKeydown, true)
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
