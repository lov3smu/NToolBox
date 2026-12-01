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

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageLayout from '@/layouts/PageLayout.vue'
import {
  activityRecord,
  dbToolsState,
  draftList,
  draftRemove,
  draftSave,
  emailTemplateDraftSupport,
  emailTemplateRemove,
  emailTemplateSave,
  emailTemplateSaveDraft,
  emailTemplateSend,
  emailTemplateSendSupport,
  emailTemplatesList,
  pluginsList,
  sqlTemplateExport,
  sqlTemplateImport,
  sqlTemplateInfer,
  sqlTemplateLearn,
  sqlTemplateRemove,
  sqlTemplateSetStatus,
  sqlTemplatesList
} from '@/api'
import { sendResourceTo, useToast } from '@/composables'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppTextarea from '@/components/AppTextarea.vue'
import CopyButton from '@/components/CopyButton.vue'
import EmailBodyEditor from '@/components/EmailBodyEditor.vue'
import EmptyState from '@/components/EmptyState.vue'
import MessageDialog from '@/components/MessageDialog.vue'
import ModalLayer from '@/components/ModalLayer.vue'
import OverflowMenu from '@/components/OverflowMenu.vue'
import RadioOption from '@/components/RadioOption.vue'
import { visibleTools } from '@shared/navTools'
import { fillSqlTemplate, matchSqlTemplateKeyword, SQL_TEMPLATE_ENGINE_NAMES } from '@shared/sqlTemplates'
import {
  EMAIL_TEMPLATE_FORMAT_NAMES,
  EMAIL_TEMPLATE_LIMITS,
  emailTemplateVariables,
  fillEmailTemplate,
  formatEmailRecipients,
  matchEmailTemplateKeyword,
  parseEmailRecipients
} from '@shared/emailTemplates'
import {
  BUILTIN_TEMPLATES,
  TEMPLATE_CATEGORIES,
  collectPluginTemplates,
  extractTemplateVariables,
  fillTemplate,
  filterTemplates,
  getTemplateById,
  getTemplateCategoryName
} from '@shared/templates'
import { t } from '@/i18n'
import { formatDateTime } from '@/utils/format'
import { renderMarkdown } from '@/utils/markdown'
import '@/styles/dev-tools.css'
import '@/styles/template-center.css'

const { showError, showSuccess, showWarning } = useToast()
const route = useRoute()
const router = useRouter()

const MODE_NAMES = {
  builtin: '内置模板',
  sql: '团队 SQL 模板',
  email: '邮件模板'
}
const templateModes = [
  { id: 'builtin', name: '内置模板' },
  { id: 'sql', name: '团队 SQL 模板' },
  { id: 'email', name: '邮件模板' }
]
const mode = ref('builtin')
const currentModeName = computed(() => MODE_NAMES[mode.value])

function debouncedRef(source, delay = 250) {
  const value = ref(source())
  let timer = null
  watch(
    source,
    (next) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        value.value = next
      }, delay)
    },
    { immediate: true }
  )
  onBeforeUnmount(() => clearTimeout(timer))
  return value
}

function applyMode(next) {
  if (!MODE_NAMES[next] || mode.value === next) return
  if (mode.value === 'email') flushEmailLocalDraft()
  mode.value = next
  if (next === 'sql' && !sqlLoaded.value) loadSqlTemplates()
  if (next === 'email') ensureEmailReady()
}

function switchMode(next) {
  if (!MODE_NAMES[next] || mode.value === next) return
  applyMode(next)
  const query = { ...route.query, mode: next }
  delete query.template
  router.replace({ path: route.path, query })
}

const sqlTemplates = ref([])
const sqlLoaded = ref(false)
const sqlQuery = ref('')
const sqlStatus = ref('all')
const sqlStatusFilters = [
  { id: 'all', name: '全部' },
  { id: 'active', name: '已启用' },
  { id: 'draft', name: '草稿' }
]
const sqlActiveId = ref('')
const sqlVariableValues = reactive({})
const removeSqlVisible = ref(false)
const removeSqlTarget = ref(null)

async function loadSqlTemplates() {
  const list = await sqlTemplatesList()
  if (Array.isArray(list)) {
    sqlTemplates.value = list
    sqlLoaded.value = true
  }
}

const filteredSqlTemplates = computed(() => {
  const keyword = sqlQuery.value.trim()
  return sqlTemplates.value.filter((item) => {
    if (sqlStatus.value !== 'all' && item.status !== sqlStatus.value) return false
    return matchSqlTemplateKeyword(item, keyword)
  })
})

const activeSqlTemplate = computed(() => {
  const current = sqlTemplates.value.find((item) => item.id === sqlActiveId.value)
  return current || filteredSqlTemplates.value[0] || null
})

const sqlVariableNames = computed(() => {
  const template = activeSqlTemplate.value
  return Array.isArray(template?.variables) ? template.variables : []
})

const filledSql = computed(() => fillSqlTemplate(activeSqlTemplate.value, sqlVariableValues).sql)

const sqlMenuItems = computed(() => {
  const template = activeSqlTemplate.value
  if (!template) return []
  const items = []
  if (template.status === 'active') items.push({ key: 'draft', label: t('停用'), icon: 'eye-off' })
  items.push({ key: 'remove', label: t('删除'), icon: 'trash', danger: true })
  return items
})

function onSqlMenuSelect(item) {
  const template = activeSqlTemplate.value
  if (!template) return
  if (item.key === 'draft') toggleSqlStatus(template, 'draft')
  else if (item.key === 'remove') requestRemoveSqlTemplate(template)
}

watch(
  () => activeSqlTemplate.value?.id,
  () => {
    for (const name of Object.keys(sqlVariableValues)) delete sqlVariableValues[name]
    intentText.value = ''
    historyOpen.value = false
    historyVersion.value = 0
  }
)

async function toggleSqlStatus(template, status) {
  const result = await sqlTemplateSetStatus(template.id, status)
  if (!result?.success) {
    showError(result?.error || t('操作失败'))
    return
  }
  const index = sqlTemplates.value.findIndex((item) => item.id === template.id)
  if (index !== -1) sqlTemplates.value[index] = { ...sqlTemplates.value[index], ...result.template }
  showSuccess(status === 'active' ? t('模板已启用') : t('模板已停用'))
}

function requestRemoveSqlTemplate(template) {
  removeSqlTarget.value = template
  removeSqlVisible.value = true
}

async function removeSqlConfirmed() {
  const target = removeSqlTarget.value
  removeSqlVisible.value = false
  if (!target) return
  const result = await sqlTemplateRemove(target.id)
  if (!result?.success) {
    showError(result?.error || t('删除失败'))
    return
  }
  sqlTemplates.value = sqlTemplates.value.filter((item) => item.id !== target.id)
  removeSqlTarget.value = null
  showSuccess(t('模板已删除'))
}

function sendSqlTemplate(targetPath = '/database') {
  const template = activeSqlTemplate.value
  if (!template) return
  if (template.status !== 'active') {
    showWarning(t('草稿模板需先启用'))
    return
  }
  const sent = sendResourceTo({ kind: 'text', text: filledSql.value, title: template.name }, targetPath, 'sql')
  if (!sent) {
    showError(t('该模板暂不支持发送'))
    return
  }
  activityRecord({
    kind: 'template',
    title: template.name,
    body: t(targetPath === '/database' ? '数据库客户端' : 'SQL 脚本生成器'),
    refId: template.id,
    route: `/template-center?mode=sql&template=${encodeURIComponent(template.id)}`
  })
}

const intentText = ref('')
const intentLoading = ref(false)
const historyOpen = ref(false)
const historyVersion = ref(0)

const historyPreview = computed(() => {
  const entry = (activeSqlTemplate.value?.history || []).find((item) => item.version === historyVersion.value)
  return entry ? entry.body : ''
})

async function inferValues() {
  const template = activeSqlTemplate.value
  if (!template) return
  if (!intentText.value.trim()) {
    showWarning(t('请先描述需求'))
    return
  }
  intentLoading.value = true
  try {
    const result = await sqlTemplateInfer({ templateId: template.id, intent: intentText.value })
    if (!result?.success) {
      showError(result?.error || t('智能填充失败'))
      return
    }
    let filled = 0
    for (const [key, value] of Object.entries(result.values || {})) {
      if (!sqlVariableNames.value.includes(key)) continue
      sqlVariableValues[key] = value
      filled += 1
    }
    if (filled) showSuccess(t('已填充 {p0} 个变量', { p0: filled }))
    else showWarning(t('没有可填充的变量'))
  } finally {
    intentLoading.value = false
  }
}

async function exportSqlTemplatesAll() {
  const result = await sqlTemplateExport()
  if (result?.canceled) return
  if (!result?.success) {
    showError(result?.error || t('导出失败'))
    return
  }
  showSuccess(t('已导出 {p0} 个模板', { p0: result.count }))
}

async function importSqlTemplatesFromFile() {
  const result = await sqlTemplateImport()
  if (result?.canceled) return
  if (!result?.success && !result?.imported) {
    showError(result?.error || t('导入失败'))
    return
  }
  await loadSqlTemplates()
  const skipped = result.skipped ? t('，跳过 {p0} 个重复模板', { p0: result.skipped }) : ''
  showSuccess(t('已导入 {p0} 个模板{p1}', { p0: result.imported || 0, p1: skipped }))
}

const learnOpen = ref(false)
const learnSource = ref('text')
const learnSources = [
  { id: 'text', name: '粘贴内容' },
  { id: 'script', name: '脚本文件' },
  { id: 'history', name: '查询历史' }
]
const learnText = ref('')
const learnFilePath = ref('')
const learnName = ref('')
const learnTags = ref('')
const learnEngine = ref('any')
const learnOperateType = ref('PUBLISH')
const learnHistoryId = ref('')
const learnLoading = ref(false)
const learnError = ref('')
const historyItems = ref([])
const historyLoaded = ref(false)

const engineOptions = Object.entries(SQL_TEMPLATE_ENGINE_NAMES).map(([value, name]) => ({ value, label: t(name) }))
const operateOptions = [
  { value: 'FIX', label: 'FIX' },
  { value: 'PUBLISH', label: 'PUBLISH' },
  { value: 'QUERY', label: 'QUERY' }
]

function openLearnDialog() {
  learnOpen.value = true
  if (learnSource.value === 'history' && !historyLoaded.value) loadHistoryItems()
}

function switchLearnSource(source) {
  learnSource.value = source
  learnError.value = ''
  if (source === 'history' && !historyLoaded.value) loadHistoryItems()
}

async function loadHistoryItems() {
  const state = await dbToolsState()
  const items = state?.history?.items
  if (Array.isArray(items)) {
    historyItems.value = items.filter((item) => item && typeof item.sql === 'string' && item.sql.trim())
    historyLoaded.value = true
  }
}

async function submitLearn() {
  learnError.value = ''
  const payload = {
    name: learnName.value.trim(),
    tags: learnTags.value.trim() || undefined,
    engine: learnEngine.value,
    operateType: learnOperateType.value
  }
  if (learnSource.value === 'text') {
    if (!learnText.value.trim()) {
      learnError.value = t('请粘贴要学习的 SQL')
      return
    }
    payload.text = learnText.value
  } else if (learnSource.value === 'script') {
    if (!learnFilePath.value.trim()) {
      learnError.value = t('请填写脚本文件路径')
      return
    }
    payload.filePath = learnFilePath.value.trim()
  } else {
    const entry = historyItems.value.find((item) => item.id === learnHistoryId.value)
    if (!entry) {
      learnError.value = t('请选择一条查询历史')
      return
    }
    payload.text = entry.sql
  }
  learnLoading.value = true
  try {
    const result = await sqlTemplateLearn(payload)
    if (!result?.success) {
      learnError.value =
        result?.code === 'duplicate'
          ? t('已存在相似模板「{p0}」', { p0: result.duplicate?.name || '' })
          : result?.error || t('学习失败')
      return
    }
    sqlStatus.value = 'all'
    sqlQuery.value = ''
    await loadSqlTemplates()
    sqlActiveId.value = result.template.id
    learnOpen.value = false
    learnText.value = ''
    learnHistoryId.value = ''
    learnName.value = ''
    learnTags.value = ''
    showSuccess(t('已生成草稿模板，确认后启用'))
  } finally {
    learnLoading.value = false
  }
}

const categories = [{ id: 'all', name: '全部' }, ...TEMPLATE_CATEGORIES]
const plugins = ref([])
const templates = computed(() => [...BUILTIN_TEMPLATES, ...collectPluginTemplates(plugins.value)])
const query = ref('')
const category = ref('all')
const activeId = ref(BUILTIN_TEMPLATES[0]?.id || '')

const searchQuery = computed({
  get() {
    if (mode.value === 'sql') return sqlQuery.value
    if (mode.value === 'email') return emailQuery.value
    return query.value
  },
  set(value) {
    if (mode.value === 'sql') sqlQuery.value = value
    else if (mode.value === 'email') emailQuery.value = value
    else query.value = value
  }
})

const searchPlaceholder = computed(() => {
  if (mode.value === 'sql') return t('搜索模板名称、标签或 SQL')
  if (mode.value === 'email') return t('搜索模板名称、标题、收件人或正文')
  return t('搜索模板名称、标签或内容')
})

const headerHint = computed(() => {
  if (mode.value === 'sql') {
    return t('{p0} 个模板 · 变量填充后复制或发送到数据库', { p0: filteredSqlTemplates.value.length })
  }
  if (mode.value === 'email') {
    return t('{p0} 个模板 · 保存后通过邮件 MCP 发送', { p0: filteredEmailTemplates.value.length })
  }
  return t('{p0} 个模板 · 选择后复制或发送到对应工具', { p0: filteredTemplates.value.length })
})

const filteredTemplates = computed(() => filterTemplates(templates.value, query.value, category.value))
const activeTemplate = computed(() => {
  const current = getTemplateById(templates.value, activeId.value)
  return current || filteredTemplates.value[0] || null
})
const activeTarget = computed(() => {
  const path = activeTemplate.value?.targetPath
  if (!path) return ''
  return visibleTools.find((tool) => tool.path === path)?.name || ''
})

const variableValues = reactive({})
const variableNames = computed(() => extractTemplateVariables(activeTemplate.value?.content || ''))
const filledContent = computed(() => fillTemplate(activeTemplate.value?.content || '', variableValues))
const markdownPreview = computed(() => activeTemplate.value?.targetPath === '/markdown-editor')
const previewBuiltinContent = debouncedRef(() => filledContent.value)
const builtinPreviewHtml = computed(() => {
  const body = renderMarkdown(previewBuiltinContent.value || '')
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#1f2937;background:#fff;word-break:break-word}pre{overflow:auto;padding:8px;background:#f3f4f6;border-radius:6px}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}a{color:#2563eb}</style></head><body>${body}</body></html>`
})

watch(
  () => activeTemplate.value?.id,
  () => {
    for (const name of Object.keys(variableValues)) delete variableValues[name]
  }
)

function sendTemplate() {
  if (!activeTemplate.value?.targetPath) return
  const sent = sendResourceTo(
    { kind: 'text', text: filledContent.value, title: activeTemplate.value.name },
    activeTemplate.value.targetPath
  )
  if (!sent) {
    showError(t('该模板暂不支持发送'))
    return
  }
  activityRecord({
    kind: 'template',
    title: t(activeTemplate.value.name),
    body: t(activeTarget.value),
    refId: activeTemplate.value.id,
    route: `/template-center?mode=builtin&template=${encodeURIComponent(activeTemplate.value.id)}`
  })
}

const EMAIL_DRAFT_KIND = 'template-email'
const emailTemplates = ref([])
const emailLoaded = ref(false)
const emailQuery = ref('')
const emailSending = ref(false)
const emailDrafting = ref(false)
const emailDraftSupport = ref({ available: false, tool: '' })
const emailSendSupport = ref({ available: false, tool: '' })
const emailDraft = ref(blankEmailDraft())
const emailVariableValues = reactive({})
const emailSavedSnapshot = ref(emailSnapshot(emailDraft.value))
const emailLocalDrafts = reactive({})
const emailPane = ref('edit')
const removeEmailVisible = ref(false)
const sendEmailVisible = ref(false)

function blankEmailDraft() {
  return { id: '', name: '', subject: '', format: 'text', body: '', to: '', cc: '' }
}

function emailSnapshot(draft) {
  return JSON.stringify([draft.name, draft.subject, draft.format, draft.body, draft.to, draft.cc])
}

const emailDirty = computed(() => emailSnapshot(emailDraft.value) !== emailSavedSnapshot.value)

const filteredEmailTemplates = computed(() => {
  const keyword = emailQuery.value.trim()
  return emailTemplates.value.filter((item) => matchEmailTemplateKeyword(item, keyword))
})

const emailVariableNames = computed(() => emailTemplateVariables(emailDraft.value))

const emailFilled = computed(() => fillEmailTemplate(emailDraft.value, emailVariableValues))

const emailPreviewText = computed(() => emailFilled.value.body || t('（正文为空）'))

const previewEmailBody = debouncedRef(() => emailFilled.value.body)

const emailPreviewHtml = computed(() => {
  const body = previewEmailBody.value || ''
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#1f2937;background:#fff;word-break:break-word}a{color:#2563eb}img{max-width:100%}</style></head><body>${body}</body></html>`
})

const sendEmailSummary = computed(() => {
  const to = parseEmailRecipients(emailDraft.value.to).recipients.length
  const cc = parseEmailRecipients(emailDraft.value.cc).recipients.length
  return t('将发送「{p0}」给 {p1} 位收件人、{p2} 位抄送人。', {
    p0: emailFilled.value.subject || emailDraft.value.subject,
    p1: to,
    p2: cc
  })
})

function clearEmailVariables() {
  for (const key of Object.keys(emailVariableValues)) delete emailVariableValues[key]
}

function emailDraftKey(id) {
  return id || '__new__'
}

function serializeEmailLocalDraft() {
  return JSON.stringify({ draft: { ...emailDraft.value }, vars: { ...emailVariableValues } })
}

function parseEmailLocalDraft(content) {
  try {
    const data = JSON.parse(content)
    return data && typeof data === 'object' && data.draft && typeof data.draft === 'object' ? data : null
  } catch {
    return null
  }
}

async function loadEmailLocalDrafts() {
  const page = await draftList(EMAIL_DRAFT_KIND, { limit: 200 })
  const items = Array.isArray(page?.items) ? page.items : []
  for (const item of items) {
    const data = parseEmailLocalDraft(item.content)
    if (data) emailLocalDrafts[item.id] = data
  }
}

let emailDraftTimer = null

function flushEmailLocalDraft() {
  clearTimeout(emailDraftTimer)
  emailDraftTimer = null
  if (!emailLoaded.value) return
  const blank = !emailDraft.value.id && emailSnapshot(emailDraft.value) === emailSnapshot(blankEmailDraft())
  const clean = emailSnapshot(emailDraft.value) === emailSavedSnapshot.value && !Object.keys(emailVariableValues).length
  if (blank || clean) return
  const key = emailDraftKey(emailDraft.value.id)
  emailLocalDrafts[key] = { draft: { ...emailDraft.value }, vars: { ...emailVariableValues } }
  draftSave(EMAIL_DRAFT_KIND, {
    id: key,
    title: emailDraft.value.name || emailDraft.value.subject || '',
    content: serializeEmailLocalDraft()
  })
}

watch(
  [emailDraft, emailVariableValues],
  () => {
    if (!emailLoaded.value) return
    clearTimeout(emailDraftTimer)
    emailDraftTimer = setTimeout(flushEmailLocalDraft, 500)
  },
  { deep: true }
)

function applyEmailTemplate(template) {
  const source = template || blankEmailDraft()
  emailDraft.value = {
    id: source.id || '',
    name: source.name || '',
    subject: source.subject || '',
    format: source.format === 'html' ? 'html' : 'text',
    body: source.body || '',
    to: formatEmailRecipients(source.to),
    cc: formatEmailRecipients(source.cc)
  }
  emailSavedSnapshot.value = emailSnapshot(emailDraft.value)
  clearEmailVariables()
  const local = emailLocalDrafts[emailDraftKey(emailDraft.value.id)]
  if (!local?.draft) return false
  const candidate = {
    ...blankEmailDraft(),
    ...local.draft,
    id: emailDraft.value.id,
    format: local.draft.format === 'html' ? 'html' : 'text'
  }
  const vars = local.vars && typeof local.vars === 'object' ? local.vars : {}
  const sameDraft = emailSnapshot(candidate) === emailSnapshot(emailDraft.value)
  const sameVars = JSON.stringify(vars) === JSON.stringify({ ...emailVariableValues })
  if (sameDraft && sameVars) return false
  emailDraft.value = candidate
  for (const [key, value] of Object.entries(vars)) {
    if (typeof value === 'string') emailVariableValues[key] = value
  }
  return true
}

async function refreshEmailSupport() {
  const [draft, send] = await Promise.all([emailTemplateDraftSupport(), emailTemplateSendSupport()])
  emailDraftSupport.value = {
    available: Boolean(draft && draft.available === true),
    tool: draft && draft.available === true && typeof draft.tool === 'string' ? draft.tool : ''
  }
  emailSendSupport.value = {
    available: Boolean(send && send.available === true),
    tool: send && send.available === true && typeof send.tool === 'string' ? send.tool : ''
  }
}

let emailReadyPromise = null

function ensureEmailReady() {
  if (!emailReadyPromise) emailReadyPromise = initEmail()
  return emailReadyPromise
}

async function initEmail() {
  await Promise.all([loadEmailLocalDrafts(), refreshEmailSupport()])
  await reloadEmailTemplates()
  emailLoaded.value = true
  applyEmailTemplate(emailTemplates.value[0] || null)
}

async function reloadEmailTemplates() {
  const list = await emailTemplatesList()
  if (Array.isArray(list)) emailTemplates.value = list
}

function selectEmailTemplate(template) {
  if (!template || template.id === emailDraft.value.id) return
  flushEmailLocalDraft()
  applyEmailTemplate(template)
  emailPane.value = 'edit'
}

function startNewEmailTemplate() {
  if (!emailDraft.value.id && !emailDirty.value) return
  flushEmailLocalDraft()
  delete emailLocalDrafts.__new__
  draftRemove(EMAIL_DRAFT_KIND, '__new__')
  applyEmailTemplate(null)
  emailPane.value = 'edit'
}

function collectEmailRecipients() {
  const to = parseEmailRecipients(emailDraft.value.to)
  const cc = parseEmailRecipients(emailDraft.value.cc)
  const invalid = [...to.invalid, ...cc.invalid]
  if (invalid.length) {
    showError(t('存在无效的邮箱地址：{p0}', { p0: invalid.join('、') }))
    return null
  }
  if (to.overflow || cc.overflow) {
    showWarning(t('收件人与抄送地址合计不能超过 {p0} 个', { p0: EMAIL_TEMPLATE_LIMITS.recipients }))
    return null
  }
  return { to: to.recipients, cc: cc.recipients }
}

async function saveEmailDraft() {
  const recipients = collectEmailRecipients()
  if (!recipients) return
  const draft = emailDraft.value
  const result = await emailTemplateSave({
    id: draft.id || undefined,
    name: draft.name,
    subject: draft.subject,
    format: draft.format,
    body: draft.body,
    to: recipients.to,
    cc: recipients.cc
  })
  if (!result?.success) {
    showError(result?.error || t('保存失败'))
    return
  }
  const saved = result.template
  emailDraft.value = {
    ...emailDraft.value,
    id: saved.id,
    name: saved.name,
    to: formatEmailRecipients(saved.to),
    cc: formatEmailRecipients(saved.cc)
  }
  emailSavedSnapshot.value = emailSnapshot(emailDraft.value)
  await reloadEmailTemplates()
  showSuccess(t('邮件模板已保存'))
}

async function removeEmailConfirmed() {
  removeEmailVisible.value = false
  const id = emailDraft.value.id
  if (!id) return
  const result = await emailTemplateRemove(id)
  if (!result?.success) {
    showError(result?.error || t('删除失败'))
    return
  }
  delete emailLocalDrafts[id]
  draftRemove(EMAIL_DRAFT_KIND, id)
  await reloadEmailTemplates()
  applyEmailTemplate(emailTemplates.value[0] || null)
  showSuccess(t('邮件模板已删除'))
}

function emailSendCheck({ requireVariables = true } = {}) {
  const recipients = collectEmailRecipients()
  if (!recipients) return { ok: false }
  const draft = emailDraft.value
  if (!recipients.to.length) return { ok: false, error: t('请至少填写一个收件人') }
  if (!draft.subject.trim()) return { ok: false, error: t('请填写邮件标题') }
  if (/[\r\n]/.test(draft.subject)) return { ok: false, error: t('邮件标题不能包含换行') }
  if (!draft.body.trim()) return { ok: false, error: t('请填写邮件正文') }
  const missing = emailFilled.value.missing
  if (requireVariables && missing.length) {
    return { ok: false, error: t('还有未填写的变量：{p0}', { p0: missing.join('、') }) }
  }
  return { ok: true, to: recipients.to, cc: recipients.cc }
}

function openSendEmail() {
  if (!emailSendSupport.value.available) {
    showError(t('未检测到发送工具（如 send_email），「发送」不可用'))
    return
  }
  const check = emailSendCheck()
  if (!check.ok) {
    if (check.error) showError(check.error)
    return
  }
  sendEmailVisible.value = true
}

async function sendEmailConfirmed() {
  sendEmailVisible.value = false
  const check = emailSendCheck()
  if (!check.ok) {
    if (check.error) showError(check.error)
    return
  }
  emailSending.value = true
  try {
    const result = await emailTemplateSend({
      id: emailDraft.value.id,
      subject: emailFilled.value.subject,
      body: emailFilled.value.body,
      format: emailDraft.value.format,
      to: check.to,
      cc: check.cc
    })
    if (!result?.success) {
      showError(result?.error || t('发送失败'))
      return
    }
    showSuccess(t('已通过 {p0} 发送', { p0: result.tool || 'MCP' }))
    activityRecord({
      kind: 'template',
      title: emailDraft.value.name || emailFilled.value.subject,
      body: t('邮件模板'),
      refId: emailDraft.value.id,
      route: emailDraft.value.id
        ? `/template-center?mode=email&template=${encodeURIComponent(emailDraft.value.id)}`
        : '/template-center?mode=email'
    })
  } finally {
    emailSending.value = false
  }
}

async function saveEmailToDrafts() {
  if (!emailDraftSupport.value.available) {
    showWarning(t('当前邮件 MCP 未提供草稿工具（如 save_draft），请在 设置 → 连接器 更换或升级支持草稿的邮件连接器'))
    return
  }
  const check = emailSendCheck({ requireVariables: false })
  if (!check.ok) {
    if (check.error) showError(check.error)
    return
  }
  emailDrafting.value = true
  try {
    const result = await emailTemplateSaveDraft({
      id: emailDraft.value.id,
      subject: emailFilled.value.subject,
      body: emailFilled.value.body,
      format: emailDraft.value.format,
      to: check.to,
      cc: check.cc
    })
    if (!result?.success) {
      showError(result?.error || t('保存邮件草稿失败'))
      refreshEmailSupport()
      return
    }
    showSuccess(t('已存入草稿箱（{p0}）', { p0: result.tool || 'MCP' }))
  } finally {
    emailDrafting.value = false
  }
}

async function applyRouteDeepLink() {
  const templateId = typeof route.query.template === 'string' ? route.query.template : ''
  if (!templateId) return
  if (templates.value.some((item) => item.id === templateId)) {
    applyMode('builtin')
    category.value = 'all'
    query.value = ''
    activeId.value = templateId
    return
  }
  if (!sqlLoaded.value) await loadSqlTemplates()
  if (sqlTemplates.value.some((item) => item.id === templateId)) {
    applyMode('sql')
    sqlStatus.value = 'all'
    sqlQuery.value = ''
    sqlActiveId.value = templateId
    return
  }
  await ensureEmailReady()
  if (!emailTemplates.value.some((item) => item.id === templateId)) return
  applyMode('email')
  if (emailDraft.value.id !== templateId) {
    selectEmailTemplate(emailTemplates.value.find((item) => item.id === templateId))
  }
}

onMounted(async () => {
  const initialMode = typeof route.query.mode === 'string' && MODE_NAMES[route.query.mode] ? route.query.mode : ''
  if (initialMode) applyMode(initialMode)
  await applyRouteDeepLink()
  const list = await pluginsList()
  if (Array.isArray(list)) {
    plugins.value = list
    // 插件模板在挂载后才可见，需在列表就绪后再匹配一次深链
    await applyRouteDeepLink()
  }
})

watch(
  () => route.query.template,
  () => {
    applyRouteDeepLink()
  }
)

watch(
  () => route.query.mode,
  (value) => {
    const next = typeof value === 'string' && MODE_NAMES[value] ? value : ''
    if (next) applyMode(next)
  }
)

onBeforeUnmount(() => {
  flushEmailLocalDraft()
})
</script>
