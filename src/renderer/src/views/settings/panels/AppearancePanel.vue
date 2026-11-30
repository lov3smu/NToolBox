<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('主题') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('主题模式') }}</span>
          <span class="setting-row-desc">{{ t('选择“跟随系统”时，会随操作系统的深色/浅色设置自动切换') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="theme-options">
            <button
              v-for="option in themeOptions"
              :key="option.value"
              type="button"
              class="theme-option"
              :class="{ active: theme === option.value }"
              @click="selectTheme(option.value)"
            >
              <span class="theme-preview" :class="`theme-preview-${option.value}`">
                <span class="preview-sidebar" />
                <span class="preview-body">
                  <span class="preview-bar" />
                  <span class="preview-line" />
                  <span class="preview-line preview-line-short" />
                </span>
              </span>
              <span class="theme-label">{{ t(option.label) }}</span>
            </button>
          </div>
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('主题配色') }}</span>
          <span class="setting-row-desc">{{ t('配色会同时作用于按钮、文字和背景，并自动适配明暗模式') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="palette-options">
            <button
              v-for="option in themeStyleOptions"
              :key="option.value"
              type="button"
              class="theme-option palette-option"
              :class="{ active: themeStyle === option.value }"
              @click="selectThemeStyle(option.value)"
            >
              <span class="palette-preview" :style="swatchStyle(option.swatch)">
                <span class="palette-sidebar" />
                <span class="palette-body">
                  <span class="palette-bar" />
                  <span class="palette-accent" />
                </span>
              </span>
              <span class="theme-label">{{ t(option.label) }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('显示') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('字体风格') }}</span>
          <span class="setting-row-desc">{{ t('衬线字体更适合长文阅读，无衬线字体界面更清爽') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            :model-value="fontFamily"
            :options="fontFamilyOptions"
            :placeholder="t('选择字体风格')"
            @update:model-value="selectFontFamily"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('字体大小') }}</span>
          <span class="setting-row-desc">{{ t('调整界面与内容区文字大小，图标和控件尺寸保持不变') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            :model-value="fontSize"
            :options="fontSizeOptions"
            :placeholder="t('选择字号')"
            @update:model-value="selectFontSize"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('内容宽度') }}</span>
          <span class="setting-row-desc">{{ t('标准宽度在超宽窗口中居中收敛，宽模式让内容铺满窗口') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            :model-value="contentWidth"
            :options="contentWidthOptions"
            :placeholder="t('选择内容宽度')"
            @update:model-value="selectContentWidth"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('背景图片') }}</span>
          <span class="setting-row-desc">{{ t('选择一张本地图片作为应用背景，会自动叠加主题色保证可读性') }}</span>
        </div>
        <div class="setting-row-control">
          <span v-if="backgroundPreview" class="background-preview">
            <img :src="backgroundPreview" alt="" />
          </span>
          <AppButton @click="chooseBackgroundImage">{{ t('选择图片') }}</AppButton>
          <AppButton v-if="backgroundImage" variant="ghost" @click="removeBackgroundImage">
            {{ t('清除') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('背景显示方式') }}</span>
          <span class="setting-row-desc">{{ t('控制背景图片的缩放与铺排方式') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            :model-value="backgroundSize"
            :options="backgroundSizeOptions"
            :placeholder="t('选择显示方式')"
            @update:model-value="selectBackgroundSize"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('背景透明度') }}</span>
          <span class="setting-row-desc">{{ t('数值越低背景图片越淡，界面内容越清晰') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="appearance-slider-field">
            <AppRangeSlider
              :model-value="backgroundOpacity"
              class="appearance-slider"
              :min="backgroundOpacityRange[0]"
              :max="backgroundOpacityRange[1]"
              :style="{ '--progress': `${backgroundOpacity}%` }"
              @update:model-value="updateBackgroundOpacity"
            />
            <span class="appearance-slider-value">{{ backgroundOpacity }}%</span>
          </div>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('背景模糊') }}</span>
          <span class="setting-row-desc">{{ t('为背景图片添加模糊效果，数值越大越朦胧') }}</span>
        </div>
        <div class="setting-row-control">
          <div class="appearance-slider-field">
            <AppRangeSlider
              :model-value="backgroundBlur"
              class="appearance-slider"
              :min="backgroundBlurRange[0]"
              :max="backgroundBlurRange[1]"
              :style="{ '--progress': `${blurProgress}%` }"
              @update:model-value="updateBackgroundBlur"
            />
            <span class="appearance-slider-value">{{ backgroundBlur }}px</span>
          </div>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('最近使用工具数') }}</span>
          <span class="setting-row-desc">{{ t('首页「最近使用」区域展示的工具数量') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect v-model="recentToolsLimit" :options="recentToolsLimitOptions" :placeholder="t('选择数量')" />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, inject } from 'vue'
import { t } from '@/i18n'
import AppButton from '@/components/AppButton.vue'
import AppRangeSlider from '@/components/AppRangeSlider.vue'
import SettingSelect from '@/components/settings/SettingSelect.vue'
import { SETTINGS_CONTEXT } from '../settingsContext'

const {
  backgroundBlur,
  backgroundBlurRange,
  backgroundImage,
  backgroundOpacity,
  backgroundOpacityRange,
  backgroundPreview,
  backgroundSize,
  backgroundSizeOptions,
  chooseBackgroundImage,
  contentWidth,
  contentWidthOptions,
  fontFamily,
  fontFamilyOptions,
  fontSize,
  fontSizeOptions,
  recentToolsLimit,
  recentToolsLimitOptions,
  removeBackgroundImage,
  selectBackgroundSize,
  selectContentWidth,
  selectFontFamily,
  selectFontSize,
  selectTheme,
  selectThemeStyle,
  swatchStyle,
  theme,
  themeOptions,
  themeStyle,
  themeStyleOptions,
  updateBackgroundBlur,
  updateBackgroundOpacity
} = inject(SETTINGS_CONTEXT)

const blurProgress = computed(() => {
  const [, max] = backgroundBlurRange
  return max > 0 ? Math.round((backgroundBlur.value / max) * 100) : 0
})
</script>
