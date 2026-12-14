<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('场景预设') }}</h3>
      <span class="setting-section-desc">{{ t('一键套用一组参数，应用后仍可逐项微调，更改会自动保存') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('模式') }}</span>
          <span class="setting-row-desc">
            {{ t('预设会覆盖温度、压缩、Agent 运行与工具预算；严格审批模式同时切回“写操作前询问”') }}
          </span>
        </div>
        <div class="setting-row-control preset-actions">
          <AppButton
            v-for="preset in aiPresets"
            :key="preset.id"
            type="button"
            :variant="appliedPresetId === preset.id ? 'primary' : 'secondary'"
            :title="t(preset.description)"
            @click="applyAiPreset(preset)"
          >
            {{ t(preset.name) }}
          </AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('人设与风格') }}</h3>
      <span class="setting-section-desc">
        {{ t('追加到系统提示词，让助手以指定身份与风格回答；不会改变工具执行与安全规则') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自定义人设') }}</span>
          <span class="setting-row-desc">
            {{ t('例如：你是一位资深后端工程师，回答先给结论，再给关键步骤与风险提示') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppTextarea
            v-model="aiPersona"
            class="persona-input"
            rows="6"
            maxlength="4000"
            spellcheck="false"
            :placeholder="t('描述希望助手扮演的角色、语气与回答偏好，留空使用默认设定')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('本地 AI 深度模式') }}</h3>
      <span class="setting-section-desc">
        {{
          t(
            '为本地模型提供工具调用适配、本地上下文压缩与纯本地 Agent 隔离；非纯本地模式下工具清单仅对 Ollama / LM Studio 生效'
          )
        }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('纯本地模式') }}</span>
          <span class="setting-row-desc">
            {{
              t(
                '模型请求、上下文压缩与工具调用只在本机完成；联网、远程数据库、HTTP、MCP 与命令行工具会被强制禁用，请将服务商切换为 Ollama 或 LM Studio'
              )
            }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="localPureMode" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('本地压缩方式') }}</span>
          <span class="setting-row-desc">{{ t(localCompressionHint) }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="localCompression" :options="localCompressionOptions" :placeholder="t('选择压缩方式')" />
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('本地工具允许清单') }}</span>
          <span class="setting-row-desc">{{ t('仅勾选的工具可用于本地模型；全部不勾选表示不限制') }}</span>
        </div>
        <div class="tool-catalog">
          <label v-for="tool in toolCatalog" :key="`allow-${tool.name}`" class="tool-catalog-item">
            <AppCheckbox
              :model-value="localAllowTools.includes(tool.name)"
              @update:model-value="toggleLocalAllowTool(tool.name)"
            />
            <span class="tool-catalog-name">{{ tool.name }}</span>
            <span class="tool-catalog-tag" :class="tool.scope">{{ t(tool.scopeLabel) }}</span>
          </label>
          <span v-if="!toolCatalog.length" class="setting-row-desc">{{ t('暂无可用工具') }}</span>
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('本地工具屏蔽清单') }}</span>
          <span class="setting-row-desc">{{ t('勾选的工具禁止本地模型调用；纯本地模式下外部工具始终禁用') }}</span>
        </div>
        <div class="tool-catalog">
          <label v-for="tool in toolCatalog" :key="`block-${tool.name}`" class="tool-catalog-item">
            <AppCheckbox
              :model-value="localBlockTools.includes(tool.name)"
              @update:model-value="toggleLocalBlockTool(tool.name)"
            />
            <span class="tool-catalog-name">{{ tool.name }}</span>
            <span class="tool-catalog-tag" :class="tool.scope">{{ t(tool.scopeLabel) }}</span>
          </label>
          <span v-if="!toolCatalog.length" class="setting-row-desc">{{ t('暂无可用工具') }}</span>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('系统提示词') }}</h3>
      <span class="setting-section-desc">
        {{ t('查看当前发送给模型的内置系统提示词，包含工具说明、记忆与仓库结构；内容只读') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('提示词查看') }}</span>
          <span class="setting-row-desc">{{ t('按当前工具开关与人设组装，不包含对话历史') }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" @click="openSystemPromptPreview">{{ t('查看') }}</AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('生成参数') }}</h3>
      <span class="setting-section-desc">{{
        t('仅影响对话请求；任务规划、上下文压缩等辅助请求使用各自的固定参数')
      }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('温度') }}</span>
          <span class="setting-row-desc">
            {{ t('0 最稳定，0.7 较平衡，1 以上更发散；留空使用供应商默认值，部分推理模型固定温度') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppInput
            v-model="aiTemperature"
            type="number"
            class="temperature-input"
            min="0"
            max="2"
            step="0.1"
            :placeholder="t('默认')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('对话显示') }}</h3>
      <span class="setting-section-desc">{{ t('控制聊天页输入框上方的信息展示') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('显示用量统计') }}</span>
          <span class="setting-row-desc">{{ t('在输入框上方显示上下文占比、速率、累计用量与缓存命中') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="usageShow" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('分场景模型') }}</h3>
      <span class="setting-section-desc">
        {{ t('规划与压缩等辅助任务可指定更便宜的模型；留空跟随当前对话模型，格式为 provider:model') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('任务规划') }}</span>
          <span class="setting-row-desc">{{ t('生成执行计划时使用；计划仅为内部参考') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingModelPicker
            v-model="scenarioPlanner"
            :options="scenarioModelOptions"
            :placeholder="t('如 bailian:qwen3.8-flash')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('上下文压缩') }}</span>
          <span class="setting-row-desc">{{ t('对话历史达到窗口阈值时压缩摘要使用') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingModelPicker
            v-model="scenarioCompression"
            :options="scenarioModelOptions"
            :placeholder="t('如 bailian:qwen3.8-flash')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('就地 AI') }}</span>
          <span class="setting-row-desc">{{ t('编辑器选区中的润色、翻译、解释等一次性操作使用') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingModelPicker
            v-model="scenarioInline"
            :options="scenarioModelOptions"
            :placeholder="t('如 bailian:qwen3.8-flash')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('上下文压缩') }}</h3>
      <span class="setting-section-desc">{{
        t('对话历史占用达到阈值时，较早的消息会被摘要压缩，避免超出模型上下文窗口')
      }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('触发阈值') }}</span>
          <span class="setting-row-desc">{{ t('历史占用达到上下文窗口的该比例时开始压缩') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="aiCompressThreshold" :options="aiCompressThresholdOptions" :placeholder="t('选择阈值')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('压缩后保留消息数') }}</span>
          <span class="setting-row-desc">{{ t('最近若干条消息保留原文，更早的内容才会被摘要') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect
            v-model="aiCompressKeepRecent"
            :options="aiCompressKeepRecentOptions"
            :placeholder="t('选择条数')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('附件限制') }}</h3>
      <span class="setting-section-desc">{{ t('限制单条消息可携带的附件数量与单个文件大小') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('附件数量') }}</span>
          <span class="setting-row-desc">{{ t('单条消息最多可添加的附件个数') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="aiMaxAttachments" :options="aiMaxAttachmentOptions" :placeholder="t('选择数量')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('图片大小上限') }}</span>
          <span class="setting-row-desc">{{ t('单张图片超过该大小时拒绝添加') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="aiMaxImageMb" :options="aiMaxImageMbOptions" :placeholder="t('选择大小')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('文本文件上限') }}</span>
          <span class="setting-row-desc">{{ t('单个文本附件超过该大小时拒绝添加') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="aiMaxTextKb" :options="aiMaxTextKbOptions" :placeholder="t('选择大小')" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('Agent 运行') }}</h3>
      <span class="setting-section-desc">{{ t('控制单次任务的循环深度与时长上限，修改后对新对话生效') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('最大执行轮次') }}</span>
          <span class="setting-row-desc">{{ t('模型与工具循环的上限，达到后停止自动执行并给出提示') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="agentMaxIterations" :options="agentMaxIterationsOptions" :placeholder="t('选择轮次')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('单任务超时') }}</span>
          <span class="setting-row-desc">{{ t('单次任务从开始到结束的时长上限，超时后停止并提示') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="agentTimeoutMin" :options="agentTimeoutMinOptions" :placeholder="t('选择时长')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('计划步骤上限') }}</span>
          <span class="setting-row-desc">{{ t('规划器最多拆分的步骤数，复杂任务可适当调高') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="agentPlanSteps" :options="agentPlanStepsOptions" :placeholder="t('选择步骤数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('并行工具数') }}</span>
          <span class="setting-row-desc">{{ t('同一轮内多个工具调用的并发上限，调低更稳、调高更快') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="agentParallelTools" :options="agentParallelToolsOptions" :placeholder="t('选择并发数')" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('工具结果预算') }}</h3>
      <span class="setting-section-desc">{{ t('超大工具输出会被截断并落盘，可用 result-read 分页读取') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('单结果上限') }}</span>
          <span class="setting-row-desc">{{ t('单个工具输出超过该大小时截断，完整内容落盘保留') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="toolResultMaxKb" :options="toolResultMaxKbOptions" :placeholder="t('选择大小')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('单次运行上限') }}</span>
          <span class="setting-row-desc">{{ t('一次任务累计工具输出的上限，超出后后续结果也会被截断') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="toolResultRunKb" :options="toolResultRunKbOptions" :placeholder="t('选择大小')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('溢出结果保留') }}</span>
          <span class="setting-row-desc">{{ t('落盘的完整工具结果保留天数，过期自动清理') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect
            v-model="toolResultRetentionDays"
            :options="toolResultRetentionOptions"
            :placeholder="t('选择天数')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('工具加载') }}</h3>
      <span class="setting-section-desc">{{ t('控制每轮请求携带的工具定义数量，减少上下文占用') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('加载方式') }}</span>
          <span class="setting-row-desc">{{ t(toolLoadingHint) }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="toolLoadingMode" :options="toolLoadingOptions" :placeholder="t('选择加载方式')" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('工具审批') }}</h3>
      <span class="setting-section-desc">{{
        t('AI 调用写操作工具前的确认策略；对话页切换后会保存所选模式（“仅对话”单独保存）')
      }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('审批策略') }}</span>
          <span class="setting-row-desc">{{ t(toolPolicyHint) }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="toolPolicy" :options="toolPolicyOptions" :placeholder="t('选择审批策略')" />
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('工具白名单') }}</span>
          <span class="setting-row-desc">{{ t('仅向模型开放勾选的工具；全部不勾选表示不限制') }}</span>
        </div>
        <div class="tool-catalog">
          <label v-for="tool in toolCatalog" :key="tool.name" class="tool-catalog-item">
            <AppCheckbox
              :model-value="aiToolAllowlist.includes(tool.name)"
              @update:model-value="toggleAllowlistTool(tool.name)"
            />
            <span class="tool-catalog-name">{{ tool.name }}</span>
          </label>
          <span v-if="!toolCatalog.length" class="setting-row-desc">{{ t('暂无可用工具') }}</span>
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('长期授权工具') }}</span>
          <span class="setting-row-desc">{{
            t(
              '在对话中授权内置工具时选择「总是允许」会在此长期保留；run-command 不写入长期授权，非自动执行策略下仍逐次确认'
            )
          }}</span>
        </div>
        <div class="tool-grant-list">
          <span v-for="key in aiToolGrants" :key="key" class="tool-grant-chip">
            <code>{{ key }}</code>
            <button type="button" class="tool-grant-remove" :aria-label="t('移除授权')" @click="removeToolGrant(key)">
              ×
            </button>
          </span>
          <span v-if="!aiToolGrants.length" class="setting-row-desc">{{ t('暂无长期授权') }}</span>
        </div>
      </div>
      <div class="setting-row is-block">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('MCP 常驻授权') }}</span>
          <span class="setting-row-desc">{{ t('在对话中授权 MCP 工具时选择「总是允许」，会在此长期保留') }}</span>
        </div>
        <div class="tool-grant-list">
          <span v-for="key in aiMcpToolGrants" :key="key" class="tool-grant-chip">
            <code>{{ key }}</code>
            <button type="button" class="tool-grant-remove" :aria-label="t('移除授权')" @click="removeMcpGrant(key)">
              ×
            </button>
          </span>
          <span v-if="!aiMcpToolGrants.length" class="setting-row-desc">{{ t('暂无常驻授权') }}</span>
        </div>
      </div>
    </div>
  </section>

  <div v-if="systemPromptDialog.visible" v-modal-shell="closeSystemPromptPreview" class="system-prompt-overlay">
    <section class="system-prompt-dialog" role="dialog" aria-modal="true" aria-labelledby="system-prompt-title">
      <header class="system-prompt-header">
        <h2 id="system-prompt-title">{{ t('系统提示词') }}</h2>
        <div class="system-prompt-actions">
          <CopyButton
            :text="systemPromptDialog.prompt"
            size="sm"
            :disabled="systemPromptDialog.loading || !systemPromptDialog.prompt"
          />
          <AppButton type="button" icon :title="t('关闭')" @click="closeSystemPromptPreview">
            <AppIcon name="close" :size="14" />
          </AppButton>
        </div>
      </header>
      <div class="system-prompt-body">
        <span v-if="systemPromptDialog.loading" class="system-prompt-hint">{{ t('加载中…') }}</span>
        <span v-else-if="systemPromptDialog.error" class="system-prompt-hint is-error">
          {{ systemPromptDialog.error }}
        </span>
        <pre v-else class="system-prompt-text">{{ systemPromptDialog.prompt }}</pre>
      </div>
      <footer class="system-prompt-footer">
        <AppButton type="button" @click="closeSystemPromptPreview">{{ t('关闭') }}</AppButton>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import {
  AppButton,
  AppSelect,
  SettingModelPicker,
  AppInput,
  AppSwitch,
  AppCheckbox,
  AppTextarea,
  AppIcon,
  CopyButton
} from '@/components'
import { t } from '@/i18n'
import { SETTINGS_CONTEXT } from '../settingsContext'
import { skillsGetToolDefinitions } from '@/ipc'
import { resolveToolExecutionScope } from '@shared/aiLocal'

const {
  agentMaxIterations,
  agentMaxIterationsOptions,
  agentParallelTools,
  agentParallelToolsOptions,
  agentPlanSteps,
  agentPlanStepsOptions,
  agentTimeoutMin,
  agentTimeoutMinOptions,
  aiCompressKeepRecent,
  aiCompressKeepRecentOptions,
  aiCompressThreshold,
  aiCompressThresholdOptions,
  usageShow,
  aiMaxAttachmentOptions,
  aiMaxAttachments,
  aiMaxImageMb,
  aiMaxImageMbOptions,
  aiMaxTextKb,
  aiMaxTextKbOptions,
  aiPersona,
  aiPresets,
  aiTemperature,
  aiToolAllowlist,
  aiMcpToolGrants,
  aiToolGrants,
  appliedPresetId,
  applyAiPreset,
  scenarioCompression,
  scenarioInline,
  scenarioModelOptions,
  scenarioPlanner,
  systemPromptDialog,
  openSystemPromptPreview,
  closeSystemPromptPreview,
  toolPolicy,
  toolPolicyHint,
  toolPolicyOptions,
  localPureMode,
  localCompression,
  localCompressionOptions,
  localCompressionHint,
  localAllowTools,
  localBlockTools,
  toolLoadingMode,
  toolLoadingHint,
  toolLoadingOptions,
  toolResultMaxKb,
  toolResultMaxKbOptions,
  toolResultRetentionDays,
  toolResultRetentionOptions,
  toolResultRunKb,
  toolResultRunKbOptions
} = inject(SETTINGS_CONTEXT) as any

const toolCatalog = ref([])

onMounted(async () => {
  try {
    const definitions = await skillsGetToolDefinitions()
    toolCatalog.value = (Array.isArray(definitions) ? definitions : [])
      .map((item) => {
        const name = item?.function?.name || ''
        const scope = resolveToolExecutionScope(name)
        return { name, scope, scopeLabel: scope === 'external' ? '外部工具' : '本机工具' }
      })
      .filter((item) => item.name)
  } catch {
    toolCatalog.value = []
  }
})

function toggleAllowlistTool(name) {
  const current = aiToolAllowlist.value
  aiToolAllowlist.value = current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
}

function toggleLocalToolList(listRef, name) {
  const current = listRef.value
  listRef.value = current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
}

function toggleLocalAllowTool(name) {
  toggleLocalToolList(localAllowTools, name)
}

function toggleLocalBlockTool(name) {
  toggleLocalToolList(localBlockTools, name)
}

function removeMcpGrant(key) {
  aiMcpToolGrants.value = aiMcpToolGrants.value.filter((item) => item !== key)
}

function removeToolGrant(key) {
  aiToolGrants.value = aiToolGrants.value.filter((item) => item !== key)
}
</script>
