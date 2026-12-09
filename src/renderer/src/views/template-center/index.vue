<template>
  <PageLayout tool-path="/template-center">
    <div class="page-body devt-page">
      <section class="panel tpl-panel">
        <div class="panel-header">
          <span class="panel-title">{{ t(currentModeName) }}</span>
          <span class="panel-hint">{{ headerHint }}</span>
        </div>
        <div class="panel-body devt-stack">
          <div class="devt-toolbar tpl-toolbar">
            <div class="tpl-mode">
              <button
                v-for="item in templateModes"
                :key="item.id"
                type="button"
                class="devt-chip"
                :class="{ 'is-active': mode === item.id }"
                :aria-pressed="mode === item.id"
                @click="switchMode(item.id)"
              >
                {{ t(item.name) }}
              </button>
            </div>
            <div v-if="mode === 'builtin'" class="tpl-filters">
              <button
                v-for="item in categories"
                :key="item.id"
                type="button"
                class="devt-chip"
                :class="{ 'is-active': category === item.id }"
                :aria-pressed="category === item.id"
                @click="category = item.id"
              >
                {{ t(item.name) }}
              </button>
            </div>
            <div v-else-if="mode === 'sql'" class="tpl-filters">
              <button
                v-for="item in sqlStatusFilters"
                :key="item.id"
                type="button"
                class="devt-chip"
                :class="{ 'is-active': sqlStatus === item.id }"
                :aria-pressed="sqlStatus === item.id"
                @click="sqlStatus = item.id"
              >
                {{ t(item.name) }}
              </button>
            </div>
            <span class="devt-spacer" />
            <AppInput
              v-model="searchQuery"
              class="devt-url-input"
              type="text"
              :placeholder="searchPlaceholder"
              spellcheck="false"
            />
            <div v-if="mode !== 'builtin'" class="tpl-toolbar-actions">
              <template v-if="mode === 'sql'">
                <AppButton size="sm" @click="importSqlTemplatesFromFile">{{ t('导入') }}</AppButton>
                <AppButton size="sm" @click="exportSqlTemplatesAll">{{ t('导出') }}</AppButton>
                <AppButton variant="primary" size="sm" @click="openLearnDialog">{{ t('学习模板') }}</AppButton>
              </template>
              <AppButton v-else-if="mode === 'email'" variant="primary" size="sm" @click="startNewEmailTemplate">
                {{ t('新建模板') }}
              </AppButton>
            </div>
          </div>

          <template v-if="mode === 'builtin'">
            <div class="tpl-layout">
              <div class="tpl-list">
                <EmptyState v-if="!filteredTemplates.length" size="sm" :description="t('没有匹配的模板')" />
                <button
                  v-for="template in filteredTemplates"
                  :key="template.id"
                  type="button"
                  class="tpl-card"
                  :class="{ 'is-active': activeTemplate?.id === template.id }"
                  :aria-pressed="activeTemplate?.id === template.id"
                  @click="activeId = template.id"
                >
                  <span class="tpl-name">{{ t(template.name) }}</span>
                  <span class="tpl-desc">{{ t(template.description) }}</span>
                  <span class="tpl-tags">
                    <span v-for="tag in template.tags" :key="tag" class="tpl-tag">{{ tag }}</span>
                    <span v-if="template.plugin" class="tpl-tag is-plugin">{{ template.plugin }}</span>
                  </span>
                </button>
              </div>

              <div v-if="activeTemplate" class="tpl-preview">
                <div class="tpl-preview-head">
                  <div class="tpl-preview-title">
                    <span class="tpl-name">{{ t(activeTemplate.name) }}</span>
                    <span class="devt-hint">{{ t(getTemplateCategoryName(activeTemplate.category)) }}</span>
                    <span v-if="activeTemplate.plugin" class="devt-hint">{{ activeTemplate.plugin }}</span>
                  </div>
                  <div class="devt-actions">
                    <CopyButton
                      :text="filledContent"
                      :label="t('复制内容')"
                      :success-message="t('已复制模板内容')"
                      variant="secondary"
                      size="sm"
                    />
                    <AppButton v-if="activeTarget" variant="primary" size="sm" @click="sendTemplate">
                      {{ t('发送到 {p0}', { p0: t(activeTarget) }) }}
                    </AppButton>
                  </div>
                </div>
                <div v-if="variableNames.length" class="tpl-vars">
                  <div class="tpl-vars-head">
                    <span class="tpl-vars-title">{{ t('模板变量') }}</span>
                    <span class="devt-hint">{{ t('填写后，复制与发送会自动替换；留空则保留占位符') }}</span>
                  </div>
                  <div class="tpl-var-grid">
                    <label v-for="name in variableNames" :key="name" class="tpl-var">
                      <span class="tpl-var-name">{{ name }}</span>
                      <AppInput
                        v-model="variableValues[name]"
                        size="sm"
                        :placeholder="t('输入 {p0}', { p0: name })"
                        spellcheck="false"
                      />
                    </label>
                  </div>
                </div>
                <iframe
                  v-if="markdownPreview"
                  class="tpl-preview-frame"
                  sandbox=""
                  :title="t('Markdown 预览')"
                  :srcdoc="builtinPreviewHtml"
                />
                <pre v-else class="tpl-pre">{{ filledContent }}</pre>
              </div>
            </div>
          </template>

          <template v-else-if="mode === 'sql'">
            <div class="tpl-layout">
              <div class="tpl-list">
                <EmptyState
                  v-if="!filteredSqlTemplates.length"
                  size="sm"
                  :description="t('还没有团队 SQL 模板，可在 AI 助手中从历史脚本学习模板')"
                />
                <button
                  v-for="template in filteredSqlTemplates"
                  :key="template.id"
                  type="button"
                  class="tpl-card"
                  :class="{ 'is-active': activeSqlTemplate?.id === template.id }"
                  :aria-pressed="activeSqlTemplate?.id === template.id"
                  @click="sqlActiveId = template.id"
                >
                  <span class="tpl-name">{{ template.name }}</span>
                  <span class="tpl-desc">{{ template.description || t('暂无说明') }}</span>
                  <span class="tpl-tags">
                    <span class="tpl-tag" :class="template.status === 'active' ? 'is-active' : 'is-draft'">
                      {{ t(template.status === 'active' ? '已启用' : '草稿') }}
                    </span>
                    <span class="tpl-tag">{{ template.operateType }}</span>
                    <span class="tpl-tag">v{{ template.version }}</span>
                    <span v-for="tag in template.tags" :key="tag" class="tpl-tag">{{ tag }}</span>
                  </span>
                </button>
              </div>

              <div v-if="activeSqlTemplate" class="tpl-preview">
                <div class="tpl-preview-head">
                  <div class="tpl-preview-title">
                    <span class="tpl-name">{{ activeSqlTemplate.name }}</span>
                    <span class="devt-hint">
                      {{ SQL_TEMPLATE_ENGINE_NAMES[activeSqlTemplate.engine] || activeSqlTemplate.engine }} ·
                      {{ t('已使用 {p0} 次', { p0: activeSqlTemplate.usageCount }) }}
                    </span>
                  </div>
                  <div class="devt-actions">
                    <template v-if="activeSqlTemplate.status === 'active'">
                      <CopyButton
                        :text="filledSql"
                        :label="t('复制内容')"
                        :success-message="t('已复制模板内容')"
                        variant="secondary"
                        size="sm"
                      />
                      <AppButton variant="primary" size="sm" @click="sendSqlTemplate('/database')">
                        {{ t('发送到数据库客户端') }}
                      </AppButton>
                      <AppButton size="sm" @click="sendSqlTemplate('/sql-generator')">
                        {{ t('发送到脚本生成器') }}
                      </AppButton>
                    </template>
                    <AppButton v-else variant="primary" size="sm" @click="toggleSqlStatus(activeSqlTemplate, 'active')">
                      {{ t('启用') }}
                    </AppButton>
                    <OverflowMenu :items="sqlMenuItems" size="sm" @select="onSqlMenuSelect">
                      <template #trigger="{ open, toggle }">
                        <AppButton
                          size="sm"
                          icon
                          :title="t('更多操作')"
                          :aria-label="t('更多操作')"
                          :aria-expanded="open"
                          @click="toggle"
                        >
                          <AppIcon name="more" :size="14" />
                        </AppButton>
                      </template>
                    </OverflowMenu>
                  </div>
                </div>
                <div v-if="activeSqlTemplate.status !== 'active'" class="tpl-draft-note">
                  {{ t('草稿模板：确认变量与 SQL 无误后再启用，启用后才能复制与发送。') }}
                </div>
                <div v-if="activeSqlTemplate.history?.length" class="tpl-history-block">
                  <div class="tpl-history-head">
                    <AppButton variant="ghost" size="xs" @click="historyOpen = !historyOpen">
                      {{
                        historyOpen
                          ? t('收起历史版本')
                          : t('历史版本（{p0}）', { p0: activeSqlTemplate.history.length })
                      }}
                    </AppButton>
                    <span class="devt-hint">{{ t('当前版本 v{p0}', { p0: activeSqlTemplate.version }) }}</span>
                  </div>
                  <div v-if="historyOpen" class="tpl-history-versions">
                    <AppButton
                      v-for="entry in activeSqlTemplate.history"
                      :key="entry.version"
                      size="xs"
                      :variant="historyVersion === entry.version ? 'primary' : 'secondary'"
                      :aria-pressed="historyVersion === entry.version"
                      @click="historyVersion = historyVersion === entry.version ? 0 : entry.version"
                    >
                      v{{ entry.version }} · {{ formatDateTime(entry.updatedAt, 'short') }}
                    </AppButton>
                  </div>
                  <pre v-if="historyOpen && historyPreview" class="tpl-pre is-history">{{ historyPreview }}</pre>
                </div>
                <div v-if="sqlVariableNames.length" class="tpl-intent">
                  <AppInput
                    v-model="intentText"
                    size="sm"
                    type="text"
                    :placeholder="t('描述需求，AI 自动填充变量，例如：把用户 42 的状态改为冻结')"
                    spellcheck="false"
                    @keyup.enter="inferValues"
                  />
                  <AppButton size="sm" :disabled="intentLoading" @click="inferValues">
                    {{ intentLoading ? t('填充中…') : t('智能填充') }}
                  </AppButton>
                </div>
                <div v-if="sqlVariableNames.length" class="tpl-vars">
                  <div class="tpl-vars-head">
                    <span class="tpl-vars-title">{{ t('模板变量') }}</span>
                    <span class="devt-hint">{{ t('填写后，复制与发送会自动替换；留空则保留占位符') }}</span>
                  </div>
                  <div class="tpl-var-grid">
                    <label v-for="name in sqlVariableNames" :key="name" class="tpl-var">
                      <span class="tpl-var-name">{{ name }}</span>
                      <AppInput
                        v-model="sqlVariableValues[name]"
                        size="sm"
                        :placeholder="t('输入 {p0}', { p0: name })"
                        spellcheck="false"
                      />
                    </label>
                  </div>
                </div>
                <pre class="tpl-pre">{{ filledSql }}</pre>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="tpl-layout tpl-layout-email">
              <div class="tpl-list">
                <EmptyState
                  v-if="!filteredEmailTemplates.length"
                  size="sm"
                  :description="t('还没有邮件模板，点击「新建模板」开始')"
                />
                <button
                  v-for="item in filteredEmailTemplates"
                  :key="item.id"
                  type="button"
                  class="tpl-card"
                  :class="{ 'is-active': emailDraft.id === item.id }"
                  :aria-pressed="emailDraft.id === item.id"
                  @click="selectEmailTemplate(item)"
                >
                  <span class="tpl-name">{{ item.name }}</span>
                  <span class="tpl-desc">{{ item.subject }}</span>
                  <span class="tpl-tags">
                    <span class="tpl-tag">{{ t(EMAIL_TEMPLATE_FORMAT_NAMES[item.format]) }}</span>
                    <span class="tpl-tag">{{ t('收件 {p0}', { p0: item.to.length }) }}</span>
                    <span v-if="item.cc.length" class="tpl-tag">{{ t('抄送 {p0}', { p0: item.cc.length }) }}</span>
                  </span>
                </button>
              </div>

              <div class="tpl-preview tpl-email-workbench" :class="`is-${emailPane}`">
                <div class="tpl-preview-head">
                  <div class="tpl-preview-title">
                    <span class="tpl-name">{{
                      emailDraft.id ? emailDraft.name || t('未命名模板') : t('新建邮件模板')
                    }}</span>
                    <span v-if="emailDirty" class="tpl-tag is-draft">{{ t('未保存') }}</span>
                  </div>
                  <div class="devt-actions">
                    <AppButton v-if="emailDraft.id" variant="danger" size="sm" @click="removeEmailVisible = true">
                      {{ t('删除') }}
                    </AppButton>
                    <AppButton size="sm" :disabled="!emailDirty" @click="saveEmailDraft">{{ t('保存') }}</AppButton>
                    <AppButton
                      size="sm"
                      :disabled="!emailDraftSupport.available || emailSending || emailDrafting"
                      :title="
                        emailDraftSupport.available
                          ? t('存入邮件草稿箱（{p0}）', { p0: emailDraftSupport.tool })
                          : t(
                              '当前邮件 MCP 未提供草稿工具（如 save_draft），请在 设置 → 连接器 更换或升级支持草稿的邮件连接器'
                            )
                      "
                      @click="saveEmailToDrafts"
                    >
                      {{ emailDrafting ? t('保存草稿中…') : t('存为草稿') }}
                    </AppButton>
                    <AppButton
                      variant="primary"
                      size="sm"
                      :disabled="!emailSendSupport.available || emailSending"
                      :title="
                        emailSendSupport.available ? undefined : t('未检测到发送工具（如 send_email），「发送」不可用')
                      "
                      @click="openSendEmail"
                    >
                      {{ emailSending ? t('发送中…') : t('发送') }}
                    </AppButton>
                  </div>
                </div>

                <div class="tpl-pane-toggle">
                  <div class="tpl-mode">
                    <button
                      type="button"
                      class="devt-chip"
                      :class="{ 'is-active': emailPane === 'edit' }"
                      :aria-pressed="emailPane === 'edit'"
                      @click="emailPane = 'edit'"
                    >
                      {{ t('编辑') }}
                    </button>
                    <button
                      type="button"
                      class="devt-chip"
                      :class="{ 'is-active': emailPane === 'preview' }"
                      :aria-pressed="emailPane === 'preview'"
                      @click="emailPane = 'preview'"
                    >
                      {{ t('预览') }}
                    </button>
                  </div>
                </div>

                <div class="tpl-email-columns">
                  <div class="tpl-email-editor-col">
                    <div class="tpl-email-grid">
                      <label class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('模板名称') }}</span>
                        <AppInput
                          v-model="emailDraft.name"
                          size="sm"
                          type="text"
                          :placeholder="t('用于列表展示')"
                          spellcheck="false"
                        />
                      </label>
                      <label class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('邮件标题') }}</span>
                        <AppInput
                          v-model="emailDraft.subject"
                          size="sm"
                          type="text"
                          :placeholder="t('支持变量占位符')"
                          spellcheck="false"
                        />
                      </label>
                      <div class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('正文格式') }}</span>
                        <div class="tpl-email-formats">
                          <RadioOption
                            v-model="emailDraft.format"
                            name="email-format"
                            value="text"
                            variant="pill"
                            size="sm"
                          >
                            {{ t('纯文本') }}
                          </RadioOption>
                          <RadioOption
                            v-model="emailDraft.format"
                            name="email-format"
                            value="html"
                            variant="pill"
                            size="sm"
                          >
                            {{ t('HTML') }}
                          </RadioOption>
                        </div>
                      </div>
                      <div class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('发送方式') }}</span>
                        <span class="devt-hint">
                          {{ t('使用 设置 → 连接器 中已启用的邮件 MCP（含 send_email 工具）发送') }}
                        </span>
                        <span class="devt-hint" :class="{ 'tpl-hint-warn': !emailSendSupport.available }">
                          {{
                            emailSendSupport.available
                              ? t('发送工具：{p0}', { p0: emailSendSupport.tool })
                              : t('未检测到发送工具（如 send_email），「发送」不可用')
                          }}
                        </span>
                        <span class="devt-hint" :class="{ 'tpl-hint-warn': !emailDraftSupport.available }">
                          {{
                            emailDraftSupport.available
                              ? t('草稿工具：{p0}', { p0: emailDraftSupport.tool })
                              : t('未检测到草稿工具（如 save_draft），「存为草稿」不可用')
                          }}
                        </span>
                      </div>
                      <label class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('收件人') }}</span>
                        <AppTextarea
                          v-model="emailDraft.to"
                          size="sm"
                          :rows="2"
                          :placeholder="t('多个地址用逗号、分号或换行分隔')"
                          spellcheck="false"
                        />
                      </label>
                      <label class="tpl-email-field">
                        <span class="tpl-field-label">{{ t('抄送') }}</span>
                        <AppTextarea
                          v-model="emailDraft.cc"
                          size="sm"
                          :rows="2"
                          :placeholder="t('可选，多个地址用逗号分隔')"
                          spellcheck="false"
                        />
                      </label>
                    </div>

                    <div v-if="emailVariableNames.length" class="tpl-vars">
                      <div class="tpl-vars-head">
                        <span class="tpl-vars-title">{{ t('模板变量') }}</span>
                        <span class="devt-hint">{{ t('变量全部填写后才能发送') }}</span>
                      </div>
                      <div class="tpl-var-grid">
                        <label v-for="name in emailVariableNames" :key="name" class="tpl-var">
                          <span class="tpl-var-name">{{ name }}</span>
                          <AppInput
                            v-model="emailVariableValues[name]"
                            size="sm"
                            :placeholder="t('输入 {p0}', { p0: name })"
                            spellcheck="false"
                          />
                        </label>
                      </div>
                    </div>

                    <div class="tpl-email-field">
                      <span class="tpl-field-label">{{ t('正文') }}</span>
                      <EmailBodyEditor
                        v-if="emailDraft.format === 'html'"
                        v-model="emailDraft.body"
                        :placeholder="t('支持变量占位符；可插入表格与图片（图片需先配置图床）')"
                      />
                      <AppTextarea
                        v-else
                        v-model="emailDraft.body"
                        size="sm"
                        mono
                        :rows="10"
                        :placeholder="t('支持变量占位符')"
                        spellcheck="false"
                      />
                    </div>
                  </div>

                  <div class="tpl-email-preview">
                    <div class="tpl-vars-head">
                      <span class="tpl-vars-title">{{ t('预览') }}</span>
                      <span class="devt-hint">{{ emailFilled.subject || t('（标题为空）') }}</span>
                    </div>
                    <iframe
                      v-if="emailDraft.format === 'html'"
                      class="tpl-email-frame"
                      sandbox=""
                      :title="t('邮件正文预览')"
                      :srcdoc="emailPreviewHtml"
                    />
                    <pre v-else class="tpl-pre is-email">{{ emailPreviewText }}</pre>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </section>

      <MessageDialog
        :visible="removeSqlVisible"
        type="confirm"
        :title="t('删除 SQL 模板')"
        :message="t('将删除模板「{p0}」，历史版本一并清除，此操作无法撤销。', { p0: removeSqlTarget?.name || '' })"
        @confirm="removeSqlConfirmed"
        @cancel="removeSqlVisible = false"
        @close="removeSqlVisible = false"
      />

      <MessageDialog
        :visible="removeEmailVisible"
        type="confirm"
        :title="t('删除邮件模板')"
        :message="t('将删除邮件模板「{p0}」，此操作无法撤销。', { p0: emailDraft.name || emailDraft.subject || '' })"
        @confirm="removeEmailConfirmed"
        @cancel="removeEmailVisible = false"
        @close="removeEmailVisible = false"
      />

      <MessageDialog
        :visible="sendEmailVisible"
        type="confirm"
        :title="t('发送邮件')"
        :message="sendEmailSummary"
        @confirm="sendEmailConfirmed"
        @cancel="sendEmailVisible = false"
        @close="sendEmailVisible = false"
      />

      <ModalLayer :visible="learnOpen" :close-on-outside="false" @close="learnOpen = false">
        <div class="tpl-dialog-overlay">
          <div class="tpl-dialog" role="dialog" :aria-label="t('从脚本学习模板')">
            <div class="tpl-dialog-head">
              <span class="tpl-dialog-title">{{ t('从脚本学习模板') }}</span>
              <span class="devt-hint">{{ t('大模型会把具体值抽象为变量，生成草稿后由你确认启用') }}</span>
            </div>
            <div class="tpl-learn-body">
              <div class="devt-toolbar">
                <button
                  v-for="source in learnSources"
                  :key="source.id"
                  type="button"
                  class="devt-chip"
                  :class="{ 'is-active': learnSource === source.id }"
                  :aria-pressed="learnSource === source.id"
                  @click="switchLearnSource(source.id)"
                >
                  {{ t(source.name) }}
                </button>
                <span class="devt-spacer" />
                <AppInput
                  v-model="learnName"
                  size="sm"
                  type="text"
                  :placeholder="t('模板名称（可选）')"
                  spellcheck="false"
                />
                <AppInput
                  v-model="learnTags"
                  size="sm"
                  type="text"
                  :placeholder="t('标签（逗号或空格分隔，可选）')"
                  spellcheck="false"
                />
                <AppSelect v-model="learnEngine" size="sm" :options="engineOptions" />
                <AppSelect v-model="learnOperateType" size="sm" :options="operateOptions" />
              </div>
              <AppTextarea
                v-if="learnSource === 'text'"
                v-model="learnText"
                size="sm"
                mono
                :rows="8"
                :placeholder="t('粘贴要学习的 SQL 脚本，脚手架会被自动去除')"
                spellcheck="false"
              />
              <div v-else-if="learnSource === 'script'" class="tpl-learn-file">
                <AppInput
                  v-model="learnFilePath"
                  size="sm"
                  type="text"
                  :placeholder="t('SQL 脚本根目录内的 .sql 文件路径')"
                  spellcheck="false"
                />
                <span class="devt-hint">{{ t('文件需位于设置中的「SQL 脚本根目录」内') }}</span>
              </div>
              <div v-else class="tpl-learn-history">
                <EmptyState v-if="!historyItems.length" size="sm" :description="t('暂无查询历史')" />
                <button
                  v-for="entry in historyItems"
                  :key="entry.id"
                  type="button"
                  class="tpl-history-item"
                  :class="{ 'is-active': learnHistoryId === entry.id }"
                  @click="learnHistoryId = learnHistoryId === entry.id ? '' : entry.id"
                >
                  <span class="tpl-history-sql">{{ entry.sql }}</span>
                  <span class="tpl-history-meta">
                    {{ entry.connectionName || t('未命名连接') }}{{ entry.database ? ` · ${entry.database}` : '' }}
                  </span>
                </button>
              </div>
            </div>
            <div class="tpl-learn-foot">
              <span v-if="learnError" class="tpl-learn-error">{{ learnError }}</span>
              <span class="devt-spacer" />
              <AppButton size="sm" @click="learnOpen = false">{{ t('取消') }}</AppButton>
              <AppButton variant="primary" size="sm" :disabled="learnLoading" @click="submitLearn">
                {{ learnLoading ? t('学习中…') : t('开始学习') }}
              </AppButton>
            </div>
          </div>
        </div>
      </ModalLayer>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'TemplateCenter' })
import {
  PageLayout,
  AppButton,
  AppIcon,
  AppInput,
  AppSelect,
  AppTextarea,
  CopyButton,
  EmptyState,
  MessageDialog,
  ModalLayer,
  OverflowMenu,
  RadioOption
} from '@/components'
import { t } from '@/i18n'
import { formatDateTime } from '@/utils/format'
import { EMAIL_TEMPLATE_FORMAT_NAMES } from '@shared/emailTemplates'
import { SQL_TEMPLATE_ENGINE_NAMES } from '@shared/sqlTemplates'
import { getTemplateCategoryName } from '@shared/templates'
import { learnSources, operateOptions, sqlStatusFilters, templateModes } from './templateCenterData'
import { EmailBodyEditor } from './components/EmailBodyEditor'
import { useTemplateCenter } from './useTemplateCenter'
import '@/styles/dev-tools.css'
import '@/styles/template-center.css'

const {
  mode,
  currentModeName,
  switchMode,
  searchQuery,
  searchPlaceholder,
  headerHint,
  categories,
  category,
  activeId,
  filteredTemplates,
  activeTemplate,
  activeTarget,
  variableValues,
  variableNames,
  filledContent,
  markdownPreview,
  builtinPreviewHtml,
  sendTemplate,
  sqlStatus,
  sqlActiveId,
  sqlVariableValues,
  filteredSqlTemplates,
  activeSqlTemplate,
  sqlVariableNames,
  filledSql,
  sqlMenuItems,
  onSqlMenuSelect,
  toggleSqlStatus,
  sendSqlTemplate,
  intentText,
  intentLoading,
  historyOpen,
  historyVersion,
  historyPreview,
  inferValues,
  exportSqlTemplatesAll,
  importSqlTemplatesFromFile,
  removeSqlVisible,
  removeSqlTarget,
  removeSqlConfirmed,
  learnOpen,
  learnSource,
  learnText,
  learnFilePath,
  learnName,
  learnTags,
  learnEngine,
  learnOperateType,
  learnHistoryId,
  learnLoading,
  learnError,
  historyItems,
  engineOptions,
  openLearnDialog,
  switchLearnSource,
  submitLearn,
  emailDraft,
  filteredEmailTemplates,
  selectEmailTemplate,
  emailPane,
  emailDirty,
  removeEmailVisible,
  removeEmailConfirmed,
  saveEmailDraft,
  emailDraftSupport,
  emailSending,
  emailDrafting,
  saveEmailToDrafts,
  emailSendSupport,
  openSendEmail,
  emailVariableNames,
  emailVariableValues,
  emailFilled,
  emailPreviewHtml,
  emailPreviewText,
  sendEmailVisible,
  sendEmailSummary,
  sendEmailConfirmed,
  startNewEmailTemplate
} = useTemplateCenter()
</script>
