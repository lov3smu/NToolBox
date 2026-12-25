<template>
  <PageLayout tool-path="/chat">
    <div class="chat-layout">
      <SessionRail
        v-if="!chatSidebarCollapsed"
        v-model:editing-title="editingTitle"
        v-model:search="sessionSearch"
        :width="chatSidebarWidth"
        :workspace-groups="workspaceGroups"
        :collapsed-groups="collapsedGroups"
        :current-session-id="currentSessionId"
        :session-menu="sessionMenu"
        :workspace-menu="workspaceMenu"
        :editing-session-id="editingSessionId"
        :search-open="sessionSearchOpen"
        :workspace-open="workspaceSectionOpen"
        :rail-more-open="railMoreOpen"
        :show-archived="showArchived"
        :format-time="formatTime"
        @new-chat="createNewChat"
        @open-knowledge="openKnowledgePage"
        @open-market="router.push('/market')"
        @add-workspace="openWorkspaceDialog"
        @toggle-search="toggleSessionSearch"
        @toggle-workspace="workspaceSectionOpen = !workspaceSectionOpen"
        @toggle-group="toggleGroup"
        @select-session="selectSession"
        @create-task="createTaskFromTemplate"
        @session-menu="toggleSessionMenu"
        @workspace-menu="toggleWorkspaceMenu"
        @workspace-new-chat="createWorkspaceChat"
        @save-title="saveEditTitle"
        @cancel-title="cancelEditTitle"
        @toggle-rail-more="railMoreOpen = !railMoreOpen"
        @rail-more="onRailMore"
        @clear-menu="closeRailMenus"
        @collapse="collapseChatSidebar"
      />
      <SplitHandle
        v-if="!chatSidebarCollapsed"
        orientation="vertical"
        :resizing="chatSidebarResizing"
        :label="t('拖动调整会话列表宽度')"
        @pointerdown="startChatSidebarResize"
        @keydown="onChatSidebarKeydown"
      />
      <main class="chat-main">
        <div class="chat-header">
          <button
            v-if="chatSidebarCollapsed"
            class="rail-restore"
            :title="t('展开会话侧栏')"
            @click="expandChatSidebar"
          >
            <AppIcon name="panel-right" />
          </button>
          <div class="chat-view-tabs" role="tablist" :aria-label="t('聊天视图切换')" @keydown="onChatTabKeydown">
            <button
              type="button"
              role="tab"
              class="chat-view-tab"
              :class="{ active: chatTab === 'chat' }"
              :aria-selected="chatTab === 'chat'"
              :tabindex="chatTab === 'chat' ? 0 : -1"
              @click="switchChatTab('chat')"
            >
              {{ t('对话') }}
              <span
                v-if="pendingApprovals.length"
                class="chat-tab-dot"
                :title="t('{count} 个操作等待授权', { count: pendingApprovals.length })"
              />
            </button>
            <button
              type="button"
              role="tab"
              class="chat-view-tab"
              :class="{ active: chatTab === 'tasks' }"
              :aria-selected="chatTab === 'tasks'"
              :tabindex="chatTab === 'tasks' ? 0 : -1"
              @click="switchChatTab('tasks')"
            >
              {{ t('任务') }}
            </button>
            <button
              type="button"
              role="tab"
              class="chat-view-tab"
              :class="{ active: chatTab === 'traces' }"
              :aria-selected="chatTab === 'traces'"
              :tabindex="chatTab === 'traces' ? 0 : -1"
              @click="switchChatTab('traces')"
            >
              {{ t('轨迹') }}
            </button>
            <button
              type="button"
              role="tab"
              class="chat-view-tab"
              :class="{ active: chatTab === 'cost' }"
              :aria-selected="chatTab === 'cost'"
              :tabindex="chatTab === 'cost' ? 0 : -1"
              @click="switchChatTab('cost')"
            >
              {{ t('成本') }}
            </button>
            <button
              type="button"
              role="tab"
              class="chat-view-tab"
              :class="{ active: chatTab === 'memory' }"
              :aria-selected="chatTab === 'memory'"
              :tabindex="chatTab === 'memory' ? 0 : -1"
              @click="switchChatTab('memory')"
            >
              {{ t('记忆') }}
            </button>
          </div>
          <button
            type="button"
            class="chat-local-badge"
            :class="{
              'is-active': localPureMode,
              'is-warning': localModeHint.active && localModeHint.tone === 'warning'
            }"
            :title="localModeActionTitle"
            :aria-pressed="localPureMode"
            :disabled="localModeBusy"
            @click="toggleLocalPureMode"
          >
            <span class="chat-local-dot" aria-hidden="true" />
            {{ localModeBadge.label }}
          </button>
          <button
            class="header-icon-btn"
            :class="{ active: contextPanelOpen }"
            :title="contextPanelOpen ? t('收起上下文面板') : t('展开上下文面板')"
            @click="toggleContextPanel"
          >
            <AppIcon name="panel-right" />
          </button>
        </div>
        <div v-if="localModeHint.active" class="chat-local-banner" :class="`is-${localModeHint.tone}`" role="status">
          <AppIcon name="lock" class="chat-local-banner-icon" />
          <span class="chat-local-banner-text">{{ localModeHint.text }}</span>
          <AppButton
            v-if="localModeHint.actionLabel"
            type="button"
            size="xs"
            :disabled="localModeBusy"
            @click="activateLocalModel"
          >
            {{ localModeHint.actionLabel }}
          </AppButton>
        </div>
        <div v-show="chatTab === 'chat'" class="messages-wrap">
          <MessageList
            ref="messageListRef"
            :messages="currentMessages"
            :loading="messagesLoading"
            :starter-prompts="starterPrompts"
            :empty-label="emptyWorkspaceLabel"
            :rollback-busy="rollbackBusy"
            :busy="loading"
            :animate-entry="!suppressAutoScroll"
            :has-more="currentSession?.messagesHasMore === true"
            :loading-earlier="currentSession?.messagesLoadingOlder === true"
            :format-tokens="formatTokens"
            @scroll="handleMessagesScroll"
            @load-earlier="loadEarlierMessages"
            @use-starter="useStarter"
            @respond-approval="respondApproval"
            @open-trace="openRunTrace"
            @copy="copyMessage"
            @edit="startEditMessage"
            @send="openMessageSendMenu"
            @rollback="requestRollback"
            @continue="handleContinue"
            @retry="handleRetryRun"
            @retry-step="handleRetryStep"
            @open-run-settings="openRunSettings"
          />
          <aside v-if="currentMessages.length" ref="questionRail" class="question-rail">
            <div ref="questionList" class="question-list">
              <button
                v-for="question in questions"
                :key="question.index"
                type="button"
                class="question-mark"
                :aria-label="question.text"
                @click="jumpToQuestion(question.index)"
                @mouseenter="showQuestionTip(question, $event)"
                @mouseleave="hideQuestionTip"
                @focus="showQuestionTip(question, $event)"
                @blur="hideQuestionTip"
              />
            </div>
            <div v-if="hoveredQuestion" class="question-tip menu-pop" :style="{ top: `${questionTipTop}px` }">
              {{ hoveredQuestion.text }}
            </div>
            <button
              type="button"
              class="scroll-latest"
              :class="{ active: !atBottom }"
              :disabled="atBottom"
              :title="t('滚到最后')"
              :aria-label="t('滚到最后')"
              @click="scrollToLatest"
            >
              <AppIcon name="arrow-down" :size="14" />
            </button>
          </aside>
        </div>
        <TaskPanel
          v-if="chatTab === 'tasks'"
          :conversation-id="currentSession?.id || ''"
          :workspace="currentSession?.workspace || ''"
          :title="currentSession?.title || ''"
          :running="loading"
          :messages="currentMessages"
          :task="currentSession?.task || null"
          :sessions="sessions"
          :workspace-info="workspaceInfo"
          :active-session-id="currentSession?.id || ''"
          :rollback-busy="rollbackBusy"
          @open-trace="openRunTrace"
          @retry="handleRetryRun"
          @rollback="requestRollback"
          @update-task="updateAgentTask"
          @select-session="selectSession"
          @open-work="openWorkOverview"
          @create-task="createTaskFromTemplate"
        />
        <RunTracePanel
          v-if="chatTab === 'traces'"
          :key="tracePanelKey"
          :focus-run-id="traceFocusId"
          :conversation-id="currentSession?.id || ''"
        />
        <MemoryPanel
          v-if="chatTab === 'memory'"
          :workspace="currentSession?.workspace || ''"
          @bind-workspace="pickWorkspace"
          @open-knowledge="openKnowledgePage"
        />
        <CostPanel v-if="chatTab === 'cost'" />
        <Transition name="dock-slide">
          <div
            v-if="chatTab === 'chat' && pendingApprovals.length"
            class="approval-dock"
            role="alertdialog"
            :aria-label="t('等待授权的操作')"
          >
            <div class="approval-dock-head">
              <span class="approval-dock-badge">
                <AppIcon name="alert-triangle" size="12" />
                {{ t('等待授权') }}
              </span>
              <span class="approval-dock-copy">
                {{
                  t('AI 需要确认 {count} 个{risk}操作后才能继续', {
                    count: pendingApprovals.length,
                    risk: pendingApprovals[0]?.risk === 'destructive' ? t('高危') : t('写')
                  })
                }}
              </span>
            </div>
            <TransitionGroup name="approval-item" tag="div" class="approval-dock-list">
              <div v-for="approval in pendingApprovals" :key="approval.approvalId" class="approval-reveal">
                <ChatApprovalCard :approval="approval" compact @respond="respondApproval" />
              </div>
            </TransitionGroup>
          </div>
        </Transition>
        <div v-show="chatTab === 'chat'" class="composer-area">
          <div class="composer">
            <Transition name="pop-fade">
              <div v-if="editingMessageIndex !== null" class="composer-edit-bar">
                <AppIcon name="edit" :size="13" />
                <span class="composer-edit-text">{{ t('正在编辑消息') }}</span>
                <span class="composer-edit-hint">{{ t('发送后将替换该消息及之后的内容') }}</span>
                <button type="button" class="composer-edit-cancel" @click="cancelEditMessage">
                  {{ t('取消编辑') }}
                </button>
              </div>
            </Transition>
            <div v-if="attachments.length" class="composer-attachments">
              <div
                v-for="att in attachments"
                :key="att.id"
                class="attachment-chip"
                :class="{ 'is-image': att.kind === 'image' }"
              >
                <button
                  v-if="att.kind === 'image'"
                  type="button"
                  class="attachment-thumb"
                  :title="att.name"
                  :aria-label="t('图片预览')"
                  @click="previewImage(att.dataUrl, att.name)"
                >
                  <img :src="att.dataUrl" :alt="att.name" />
                </button>
                <AppIcon v-else name="file" :size="14" />
                <span v-if="att.kind !== 'image'" class="attachment-name">{{ att.name }}</span>
                <button class="attachment-remove" :title="t('移除')" @click="removeAttachment(att.id)">×</button>
              </div>
            </div>
            <AppTextarea
              ref="inputRef"
              v-model="inputText"
              plain
              class="composer-input"
              :placeholder="loading ? t('运行中，输入补充指令；将在下一步生效') : composerPlaceholder"
              :disabled="!hasCurrentApiKey"
              @input="resizeInput"
              @keydown="onComposerKeydown"
              @paste="onComposerPaste"
            />
            <div class="composer-toolbar">
              <div class="composer-toolbar-left">
                <div class="plus-wrap">
                  <button class="composer-icon-btn plus-btn" :title="t('快捷指令')" @click.stop="toggleCommandMenu">
                    <AppIcon name="plus" :size="16" />
                  </button>
                  <div v-if="commandMenuOpen" v-clamp-viewport class="plus-menu command-menu" role="menu" @click.stop>
                    <button type="button" role="menuitem" @click="insertCommandTemplate(t('目标：'))">
                      {{ t('目标') }}
                    </button>
                    <button type="button" role="menuitem" @click="insertCommandTemplate(t('计划：'))">
                      {{ t('计划') }}
                    </button>
                  </div>
                </div>
                <div class="plus-wrap">
                  <button
                    class="composer-icon-btn"
                    :title="t('添加附件')"
                    @click.stop="attachMenuOpen = !attachMenuOpen"
                  >
                    <AppIcon name="paperclip" size="16" />
                  </button>
                  <div v-if="attachMenuOpen" v-clamp-viewport class="plus-menu" role="menu" @click.stop>
                    <button
                      role="menuitem"
                      :disabled="!modelSupportsImage"
                      :title="modelSupportsImage ? t('添加图片') : t('当前模型未启用图片输入')"
                      @click="chooseImages"
                    >
                      {{ t('添加图片') }}
                    </button>
                    <button role="menuitem" @click="chooseFiles">{{ t('添加文件') }}</button>
                  </div>
                </div>
                <div class="composer-select" :title="t('工具审批模式')">
                  <AppSelect
                    v-model="approvalMode"
                    class="composer-approval-select"
                    :options="approvalModeOptions"
                    size="sm"
                  />
                </div>
              </div>
              <div class="composer-toolbar-right">
                <div class="model-picker-wrap">
                  <template v-if="selectableProviders.length > 0">
                    <SettingModelPicker
                      class="chat-model-picker"
                      :model-value="selectedModelValue"
                      :display-value="selectedModelLabel"
                      :options="chatModelOptions"
                      :placeholder="t('选择模型')"
                      size="sm"
                      @change="chooseModelValue"
                    />
                    <button
                      v-if="modelSupportsThinking"
                      type="button"
                      class="model-chip model-level-chip"
                      :class="{ open: modelMenuOpen }"
                      :title="t('选择推理等级')"
                      @click.stop="toggleModelMenu"
                    >
                      <span class="model-chip-level">{{ reasoningLevelLabel }}</span>
                      <AppIcon name="chevron-down" :size="11" class="chevron" :class="{ open: modelMenuOpen }" />
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    class="model-chip disabled is-warning"
                    :title="
                      showKeyWarning
                        ? t('{provider} 尚未配置 API Key，AI 助手暂不可用', {
                            provider: currentProvider?.name || t('当前服务商')
                          })
                        : t('请先在设置 > 模型中配置 API Key 与模型')
                    "
                    @click="openSettings('api')"
                  >
                    <AppIcon name="maximize" size="14" />
                    {{ showKeyWarning ? t('未配置 API Key') : t('未配置模型') }}
                  </button>
                  <div v-if="modelMenuOpen" v-clamp-viewport class="model-menu menu-pop" role="menu" @click.stop>
                    <div class="model-menu-list">
                      <button
                        v-for="level in reasoningLevels"
                        :key="level.value"
                        type="button"
                        role="menuitem"
                        class="model-menu-option"
                        :class="{ active: thinkingMode === level.value }"
                        @click="chooseReasoningLevel(level.value)"
                      >
                        <span class="model-menu-option-name">
                          {{ t(level.label) }}
                          <span class="model-menu-option-hint">{{ t(level.hint) }}</span>
                        </span>
                        <AppIcon
                          v-if="thinkingMode === level.value"
                          name="check"
                          :size="14"
                          :stroke-width="2.4"
                          class="model-menu-check"
                        />
                      </button>
                    </div>
                  </div>
                </div>
                <div class="composer-actions">
                  <button
                    v-if="loading && inputText.trim()"
                    class="send-circle"
                    :title="t('发送补充指令')"
                    :aria-label="t('发送补充指令')"
                    @click="sendMessage"
                  >
                    <AppIcon name="arrow-up" :size="16" />
                  </button>
                  <button
                    v-if="loading"
                    class="send-circle pause"
                    :title="t('暂停（当前步骤完成后生效）')"
                    :aria-label="t('暂停（当前步骤完成后生效）')"
                    @click="pauseResponse"
                  >
                    <AppIcon name="pause" :size="14" />
                  </button>
                  <button
                    v-if="!loading"
                    class="send-circle"
                    :disabled="!canSend"
                    :title="t('发送')"
                    @click="sendMessage"
                  >
                    <AppIcon name="arrow-up" :size="16" />
                  </button>
                  <button
                    v-else
                    class="send-circle stop"
                    :title="t('停止（Esc）')"
                    :aria-label="t('停止（Esc）')"
                    @click="stopResponse"
                  >
                    <AppIcon name="stop" :size="14" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div class="composer-meta">
            <div class="composer-workspace">
              <button
                v-if="!currentSession?.workspace"
                type="button"
                class="composer-workspace-pick"
                :title="t('为当前会话绑定工作区，绑定后不可更换')"
                @click="pickWorkspace"
              >
                <AppIcon name="folder-plus" />
                <span>{{ t('选择工作区') }}</span>
              </button>
              <WorkspaceHoverCard
                v-else
                inline
                :name="workspaceLabel(currentSession.workspace)"
                :path="currentSession.workspace"
                :description="workspaceDescription(currentSession.workspace)"
                :icon="workspaceIconId(currentSession.workspace)"
                :color="workspaceIconColor(currentSession.workspace)"
              >
                <span class="composer-workspace-bound">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    :style="
                      workspaceIconColor(currentSession.workspace)
                        ? { color: workspaceIconColor(currentSession.workspace) }
                        : null
                    "
                  >
                    <path :d="workspaceIconPath(currentSession.workspace)" />
                  </svg>
                  <span class="composer-workspace-name">{{ workspaceLabel(currentSession.workspace) }}</span>
                  <span class="composer-workspace-tag">{{ t('已绑定') }}</span>
                </span>
              </WorkspaceHoverCard>
              <button
                v-if="workspaceInfo?.isGit"
                type="button"
                class="composer-workspace-bound composer-workspace-branch"
                :title="t('切换 Git 分支')"
                @click.stop="onBranchTrigger"
              >
                <AppIcon name="branch" :size="14" />
                <span>{{ workspaceInfo.branch || 'detached' }}</span>
              </button>
            </div>
            <div v-if="loading" class="run-clock" :class="{ 'is-near': runNearLimit }">
              <AppIcon name="clock" :size="13" />
              <span v-if="runPhase?.text" class="run-clock-phase" role="status" aria-live="polite">
                {{ runPhase.text }}
              </span>
              <span v-if="runPhase?.iteration" class="run-clock-iteration">
                {{ t('第 {count} 轮', { count: runPhase.iteration }) }}
              </span>
              <span>{{ t('已运行 {time}', { time: formatRunClock(runElapsedMs) }) }}</span>
              <template v-if="runDeadline?.timeoutMs">
                <span class="run-clock-limit"
                  >/ {{ t('上限 {time}', { time: formatRunClock(runDeadline.timeoutMs) }) }}</span
                >
              </template>
              <span v-if="runNearLimit" class="run-clock-hint">{{ t('即将到达时限') }}</span>
            </div>
            <div v-if="showUsage && currentMessages.length" class="chat-stats">
              <button
                class="stat-chip"
                :class="{ open: usageDetail === 'context' }"
                :aria-expanded="usageDetail === 'context'"
                :title="t('点击查看上下文详情')"
                @click.stop="toggleUsageDetail('context')"
              >
                <span class="stat-ring" :class="contextState" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16">
                    <circle class="ring-track" cx="12" cy="12" r="9" />
                    <circle class="ring-value" cx="12" cy="12" r="9" :style="contextRingStyle" />
                  </svg>
                </span>
                <span class="stat-text"
                  >{{ t('上下文') }} <b>{{ contextPercent }}%</b></span
                >
              </button>
              <button
                class="stat-chip"
                :class="{ open: usageDetail === 'rate' }"
                :disabled="!hasRateData"
                :aria-expanded="usageDetail === 'rate'"
                :title="hasRateData ? t('点击查看速率详情') : t('暂无速率数据')"
                @click.stop="toggleUsageDetail('rate')"
              >
                <span class="stat-text"
                  >{{ t('速率') }} <b>{{ rateDisplay }}</b></span
                >
              </button>
              <button
                class="stat-chip"
                :class="{ open: usageDetail === 'total' }"
                :disabled="!hasUsageData"
                :aria-expanded="usageDetail === 'total'"
                :title="hasUsageData ? t('点击查看 token 用量详情') : t('暂无用量数据')"
                @click.stop="toggleUsageDetail('total')"
              >
                <span class="stat-text"
                  >{{ t('累计') }} <b>{{ totalDisplay }}</b></span
                >
              </button>
              <button
                class="stat-chip"
                :class="{ open: usageDetail === 'cache' }"
                :disabled="!hasCacheData"
                :aria-expanded="usageDetail === 'cache'"
                :title="hasCacheData ? t('点击查看缓存命中详情') : t('暂无缓存数据')"
                @click.stop="toggleUsageDetail('cache')"
              >
                <span class="stat-text"
                  >{{ t('缓存命中') }} <b>{{ cacheDisplay }}</b></span
                >
              </button>

              <div v-if="usageDetail" v-clamp-viewport class="usage-pop menu-pop" @click.stop>
                <template v-if="usageDetail === 'context'">
                  <div class="usage-pop-title">{{ t('上下文使用') }}</div>
                  <div class="usage-pop-grid">
                    <span>{{ t('窗口大小') }}</span
                    ><b>{{ formatTokens(contextWindowSize) }} tokens</b> <span>{{ t('已用') }}</span
                    ><b>{{ formatTokens(contextTokens) }} tokens</b> <span>{{ t('剩余') }}</span
                    ><b>{{ formatTokens(remainingContextTokens) }} tokens</b> <span>{{ t('占比') }}</span
                    ><b :class="contextState">{{ contextPercent }}%</b>
                  </div>
                  <div v-if="currentSession?.context" class="usage-pop-note">
                    {{
                      t('已压缩 {before} → {after} tokens', {
                        before: formatTokens(currentSession.context.beforeTokens),
                        after: formatTokens(currentSession.context.afterTokens)
                      })
                    }}
                  </div>
                  <div v-if="currentSession" class="usage-pop-actions">
                    <AppButton size="xs" :disabled="loading || compressBusy" @click="compressNow">
                      {{ compressBusy ? t('压缩中…') : t('立即压缩') }}
                    </AppButton>
                    <AppButton
                      v-if="currentSession.context?.summary"
                      variant="ghost"
                      size="xs"
                      @click="contextSummaryOpen = !contextSummaryOpen"
                    >
                      {{ contextSummaryOpen ? t('收起摘要') : t('查看摘要') }}
                    </AppButton>
                  </div>
                  <div v-if="contextSummaryOpen && currentSession?.context?.summary" class="usage-pop-summary">
                    {{ currentSession.context.summary }}
                  </div>
                </template>
                <template v-else-if="usageDetail === 'rate'">
                  <div class="usage-pop-title">{{ t('Token 速率') }}</div>
                  <div class="usage-pop-grid">
                    <span>{{ t('生成速率') }}</span
                    ><b>{{ sessionTokenRate }} t/s</b> <span>{{ t('输出 tokens') }}</span
                    ><b>{{ formatTokens(sessionCompletionTokens) }}</b> <span>{{ t('生成耗时') }}</span
                    ><b>{{ generationMs ? formatDurationMs(generationMs) : '--' }}</b> <span>{{ t('请求次数') }}</span
                    ><b>{{ t('{count} 次', { count: sessionCallCount }) }}</b>
                  </div>
                  <div v-if="!generationMs" class="usage-pop-note">
                    {{ t('旧会话缺少计时数据，速率从下一条回复开始统计') }}
                  </div>
                </template>
                <template v-else-if="usageDetail === 'total'">
                  <div class="usage-pop-title">{{ t('Token 用量') }}</div>
                  <div class="usage-pop-grid">
                    <span>{{ t('输入') }}</span
                    ><b>{{ formatTokens(sessionPromptTokens) }}</b> <span>{{ t('输出') }}</span
                    ><b>{{ formatTokens(sessionCompletionTokens) }}</b> <span>{{ t('合计') }}</span
                    ><b>{{ formatTokens(sessionTokenTotal) }}</b> <span>{{ t('请求次数') }}</span
                    ><b>{{ t('{count} 次', { count: sessionCallCount }) }}</b> <span>{{ t('估算费用') }}</span
                    ><b>{{ costDisplay }}</b>
                  </div>
                  <div v-if="sessionUsageEstimated" class="usage-pop-note">{{ t('部分用量为本地估算值') }}</div>
                  <div v-if="hasCostData" class="usage-pop-note">{{ t('费用为按模型价格估算值，仅供参考') }}</div>
                </template>
                <template v-else>
                  <div class="usage-pop-title">{{ t('缓存命中') }}</div>
                  <div class="usage-pop-grid">
                    <span>{{ t('命中率') }}</span
                    ><b>{{ cacheHitPercent }}%</b> <span>{{ t('命中 tokens') }}</span
                    ><b>{{ formatTokens(sessionCachedTokens) }}</b> <span>{{ t('提示 tokens') }}</span
                    ><b>{{ formatTokens(sessionPromptTokens) }}</b> <span>{{ t('未命中') }}</span
                    ><b>{{ formatTokens(unCachedTokens) }}</b>
                  </div>
                  <div class="usage-pop-note">{{ t('命中率基于服务商返回的缓存用量，未返回时显示 0%') }}</div>
                </template>
              </div>
            </div>
          </div>
        </div>
        <AppFilePicker ref="imageInput" accept="image/*" multiple class="hidden-file" @change="onImagePicked" />
        <AppFilePicker ref="fileInput" multiple class="hidden-file" @change="onFilePicked" />
      </main>
      <div class="context-scrim" :class="{ 'is-open': contextPanelOpen }" @click="toggleContextPanel" />
      <div class="context-resize-handle" :class="{ 'is-hidden': !contextPanelOpen }" @mousedown="startContextResize" />
      <aside
        class="context-panel"
        :class="{ 'is-hidden': !contextPanelOpen, 'is-resizing': isResizingContext }"
        :style="{ '--context-width': `${contextPanelWidth}px` }"
        :inert="!contextPanelOpen || undefined"
        :aria-hidden="!contextPanelOpen || undefined"
      >
        <div class="context-head">
          <div class="context-head-title">
            <span class="context-head-icon">
              <AppIcon name="list-tree" />
            </span>
            <span>{{ t('上下文') }}</span>
          </div>
          <button class="context-close" :title="t('收起面板')" @click="toggleContextPanel">
            <AppIcon name="close" />
          </button>
        </div>

        <EmptyState
          v-if="!currentSession"
          class="context-empty"
          size="sm"
          icon="panel-right"
          :title="t('创建会话后查看上下文')"
        />

        <div v-else class="context-scroll">
          <section class="ctx-overview">
            <div class="ctx-updated">
              <span class="ctx-live-dot" :class="{ active: loading }" />
              {{ t('更新于 {time}', { time: formatDateTime(currentSession.updatedAt) }) }}
            </div>
            <div class="ctx-overview-title">{{ currentSession.title || t('新会话') }}</div>
            <div class="ctx-overview-desc">
              {{ currentSession.workspace ? t('工作区协作会话') : t('尚未绑定工作区') }} ·
              {{ currentProvider?.name || t('未选择服务商') }}
            </div>
            <div class="ctx-metrics">
              <div>
                <strong>{{ turnCount }}</strong>
                <span>{{ t('轮对话') }}</span>
              </div>
              <div>
                <strong>{{ sessionToolRuns.length }}</strong>
                <span>{{ t('次工具') }}</span>
              </div>
              <div>
                <strong>{{ formatTokens(sessionTokenTotal) }}</strong>
                <span>tokens</span>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('env') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('env')"
              @click="toggleSectionCollapsed('env')"
            >
              <span class="ctx-section-title">{{ t('环境信息') }}</span>
              <span v-if="currentSession.workspace" class="ctx-link is-static">{{ t('已绑定') }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('env')">
              <div v-if="!currentSession.workspace" class="ctx-empty-row">
                <span>{{ t('未绑定工作区，可在输入框下方选择') }}</span>
              </div>
              <div v-else class="ctx-env">
                <div class="env-row">
                  <span class="env-key">{{ t('工作区') }}</span>
                  <button class="env-value link" :title="currentSession.workspace" @click="openWorkspaceRoot">
                    {{ workspaceLabel(currentSession.workspace) }}
                  </button>
                </div>
                <div v-if="workspaceDescription(currentSession.workspace)" class="env-row">
                  <span class="env-key">{{ t('描述') }}</span>
                  <span class="env-value">{{ workspaceDescription(currentSession.workspace) }}</span>
                </div>
                <div class="env-row">
                  <span class="env-key">{{ t('目录') }}</span>
                  <span class="env-value mono" :title="currentSession.workspace">{{ currentSession.workspace }}</span>
                </div>
                <div class="env-row">
                  <span class="env-key">{{ t('版本') }}</span>
                  <span class="env-value">
                    <template v-if="workspaceInfo?.isGit">
                      <button
                        type="button"
                        class="env-branch"
                        :title="t('切换 Git 分支')"
                        @click.stop="onBranchTrigger"
                      >
                        <AppIcon name="branch" :size="11" />
                        {{ workspaceInfo.branch || 'detached' }}
                      </button>
                      <span v-if="workspaceInfo.isWorktree" class="env-worktree">worktree</span>
                      <span v-if="workspaceInfo.ahead" class="env-ahead">↑{{ workspaceInfo.ahead }}</span>
                      <span v-if="workspaceInfo.behind" class="env-behind">↓{{ workspaceInfo.behind }}</span>
                    </template>
                    <span v-else class="env-muted">{{ workspaceInfoLoading ? t('读取中...') : t('非 Git 仓库') }}</span>
                  </span>
                </div>
                <div class="env-row">
                  <span class="env-key">{{ t('变更') }}</span>
                  <span class="env-value">
                    <span v-if="workspaceInfo && workspaceInfo.isGit" class="env-change">
                      <span :class="['env-change-dot', { clean: !workspaceInfo.changes }]" />
                      {{ workspaceInfo.changes ? t('{count} 个文件', { count: workspaceInfo.changes }) : t('无变更') }}
                    </span>
                    <span v-else class="env-muted">--</span>
                  </span>
                </div>
                <div v-if="workspaceInfo?.lastCommit" class="env-row">
                  <span class="env-key">{{ t('提交') }}</span>
                  <span class="env-value" :title="workspaceInfo.lastCommit.subject">
                    {{ workspaceInfo.lastCommit.subject }}
                  </span>
                </div>
                <div v-if="workspaceInfo?.error" class="ctx-alert">{{ workspaceInfo.error }}</div>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('subagents') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('subagents')"
              @click="toggleSectionCollapsed('subagents')"
            >
              <span class="ctx-section-title">{{ t('子智能体') }}</span>
              <span class="ctx-count">{{ workspaceSubagents.length }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('subagents')">
              <div v-if="workspaceSubagents.length === 0" class="ctx-empty-row">
                {{ t('暂无子智能体任务') }}
              </div>
              <div v-else class="ctx-list">
                <div
                  v-for="run in visibleItems(workspaceSubagents, 'subagents', 4)"
                  :key="run.key"
                  class="ctx-run"
                  :class="run.status"
                >
                  <span class="ctx-run-dot" />
                  <div class="ctx-run-main">
                    <div class="ctx-run-text">
                      <span class="ctx-run-name">{{ run.task }}</span>
                      <span
                        v-if="run.output || run.error"
                        class="ctx-run-output"
                        :class="{ 'is-error': run.error && !run.output }"
                      >
                        {{ subagentOutputPreview(run.output || run.error) }}
                      </span>
                    </div>
                    <span class="ctx-run-meta">
                      {{ run.statusText }}{{ run.duration ? ` · ${formatDurationMs(run.duration)}` : '' }}
                    </span>
                  </div>
                </div>
                <button v-if="workspaceSubagents.length > 4" class="ctx-more" @click="toggleSection('subagents')">
                  {{
                    expandedSections.subagents
                      ? t('收起')
                      : t('查看更多 ({count})', { count: workspaceSubagents.length - 4 })
                  }}
                </button>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('runs') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('runs')"
              @click="toggleSectionCollapsed('runs')"
            >
              <span class="ctx-section-title">{{ t('后台进程') }}</span>
              <span class="ctx-count">{{ workspaceToolRuns.length }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('runs')">
              <div v-if="workspaceToolRuns.length === 0" class="ctx-empty-row">{{ t('暂无工具执行记录') }}</div>
              <div v-else class="ctx-list">
                <div
                  v-for="run in visibleItems(workspaceToolRuns, 'runs', 4)"
                  :key="run.key"
                  class="ctx-run"
                  :class="run.status"
                >
                  <span class="ctx-run-dot" />
                  <div class="ctx-run-main">
                    <span class="ctx-run-name">{{ run.name }}</span>
                    <span class="ctx-run-meta">
                      {{ run.statusText }}{{ run.duration ? ` · ${formatDurationMs(run.duration)}` : '' }}
                    </span>
                  </div>
                </div>
                <button v-if="workspaceToolRuns.length > 4" class="ctx-more" @click="toggleSection('runs')">
                  {{
                    expandedSections.runs ? t('收起') : t('查看更多 ({count})', { count: workspaceToolRuns.length - 4 })
                  }}
                </button>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('artifacts') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('artifacts')"
              @click="toggleSectionCollapsed('artifacts')"
            >
              <span class="ctx-section-title">{{ t('产出') }}</span>
              <span class="ctx-count">{{ workspaceArtifacts.length }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('artifacts')">
              <div v-if="workspaceArtifacts.length === 0" class="ctx-empty-row">
                {{ t('AI 写入的文件会显示在这里') }}
              </div>
              <div v-else class="ctx-list">
                <button
                  v-for="item in visibleItems(workspaceArtifacts, 'artifacts', 4)"
                  :key="item.key"
                  class="ctx-file"
                  :title="item.target || item.path"
                  @click="openSource(item)"
                >
                  <span class="ctx-file-icon">
                    <AppIcon name="file" />
                  </span>
                  <span class="ctx-file-copy">
                    <span class="ctx-file-name">{{ item.label }}</span>
                    <span class="ctx-file-path">{{ item.detail }}</span>
                  </span>
                </button>
                <button v-if="workspaceArtifacts.length > 4" class="ctx-more" @click="toggleSection('artifacts')">
                  {{
                    expandedSections.artifacts
                      ? t('收起')
                      : t('查看更多 ({count})', { count: workspaceArtifacts.length - 4 })
                  }}
                </button>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('web') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('web')"
              @click="toggleSectionCollapsed('web')"
            >
              <span class="ctx-section-title">{{ t('网页查阅') }}</span>
              <span class="ctx-count">{{ workspaceWebPages.length }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('web')">
              <div v-if="workspaceWebPages.length === 0" class="ctx-empty-row">
                {{ t('AI 阅读的网页会显示在这里') }}
              </div>
              <div v-else class="ctx-list">
                <button
                  v-for="item in visibleItems(workspaceWebPages, 'web', 4)"
                  :key="item.key"
                  class="ctx-web"
                  :title="item.url"
                  @click="openSource(item)"
                >
                  <span class="ctx-web-icon">
                    <AppIcon name="globe" />
                  </span>
                  <span class="ctx-web-copy">
                    <span class="ctx-web-title">{{ item.label }}</span>
                    <span class="ctx-web-host">{{ item.detail }}</span>
                  </span>
                </button>
                <button v-if="workspaceWebPages.length > 4" class="ctx-more" @click="toggleSection('web')">
                  {{
                    expandedSections.web ? t('收起') : t('查看更多 ({count})', { count: workspaceWebPages.length - 4 })
                  }}
                </button>
              </div>
            </div>
          </section>

          <section class="ctx-section" :class="{ 'is-collapsed': isSectionCollapsed('sources') }">
            <button
              type="button"
              class="ctx-section-head"
              :aria-expanded="!isSectionCollapsed('sources')"
              @click="toggleSectionCollapsed('sources')"
            >
              <span class="ctx-section-title">{{ t('来源') }}</span>
              <span class="ctx-count">{{ workspaceSources.length }}</span>
              <AppIcon name="chevron-down" class="ctx-section-chevron" />
            </button>
            <div v-show="!isSectionCollapsed('sources')">
              <div v-if="workspaceSources.length === 0" class="ctx-empty-row">{{ t('暂无引用来源') }}</div>
              <div v-else class="ctx-list">
                <button
                  v-for="item in visibleItems(workspaceSources, 'sources', 5)"
                  :key="item.key"
                  class="ctx-source"
                  :class="{ disabled: !item.target }"
                  :title="item.detail || item.label"
                  @click="openSource(item)"
                >
                  <span class="ctx-source-type">{{ sourceTypeLabel(item.type) }}</span>
                  <span class="ctx-source-copy">
                    <span class="ctx-source-name">{{ item.label }}</span>
                    <span class="ctx-source-detail">{{ item.detail }}</span>
                  </span>
                </button>
                <button v-if="workspaceSources.length > 5" class="ctx-more" @click="toggleSection('sources')">
                  {{
                    expandedSections.sources
                      ? t('收起')
                      : t('查看更多 ({count})', { count: workspaceSources.length - 5 })
                  }}
                </button>
              </div>
            </div>
          </section>
        </div>

        <div class="context-foot">{{ t('上下文仅保存在本机') }}</div>
      </aside>
    </div>
    <Teleport to="body">
      <div
        v-if="sessionMenu"
        v-clamp-viewport
        role="menu"
        class="session-menu menu-pop"
        :style="{ left: `${sessionMenu.x}px`, top: `${sessionMenu.y}px` }"
        @click.stop
      >
        <button role="menuitem" @click="handleSessionAction('pin')">
          <AppIcon name="pin" />
          <span>{{ menuSession?.pinned ? t('取消置顶') : t('置顶会话') }}</span>
        </button>
        <button role="menuitem" @click="handleSessionAction('rename')">
          <AppIcon name="edit" />
          <span>{{ t('重命名') }}</span>
        </button>
        <button role="menuitem" @click="handleSessionAction('fork')">
          <AppIcon name="branch" />
          <span>{{ t('分叉会话') }}</span>
        </button>
        <div class="session-menu-divider" role="separator" />
        <button role="menuitem" @click="handleSessionAction('copyId')">
          <AppIcon name="copy" />
          <span>{{ t('复制 Session ID') }}</span>
        </button>
        <button
          role="menuitem"
          :disabled="!menuSession?.workspace"
          :title="menuSession?.workspace ? t('在文件夹显示') : t('当前会话未关联工作区')"
          @click="handleSessionAction('reveal')"
        >
          <AppIcon name="folder" />
          <span>{{ t('在文件夹显示') }}</span>
        </button>
        <button role="menuitem" @click="handleSessionAction('export')">
          <AppIcon name="download" />
          <span>{{ t('导出为 Markdown') }}</span>
        </button>
        <button role="menuitem" @click="handleSessionAction('recipe')">
          <AppIcon name="sparkles" />
          <span>{{ t('沉淀为 Recipe') }}</span>
        </button>
        <div class="session-menu-divider" role="separator" />
        <button role="menuitem" @click="handleSessionAction('archive')">
          <AppIcon name="archive" />
          <span>{{ menuSession?.archived ? t('取消归档') : t('归档会话') }}</span>
        </button>
        <button role="menuitem" class="danger" @click="handleSessionAction('delete')">
          <AppIcon name="trash" />
          <span>{{ t('删除会话') }}</span>
        </button>
      </div>
      <div
        v-if="workspaceMenu"
        v-clamp-viewport
        role="menu"
        class="session-menu menu-pop"
        :style="{ left: `${workspaceMenu.x}px`, top: `${workspaceMenu.y}px` }"
        @click.stop
      >
        <button role="menuitem" @click="handleWorkspaceAction('pin')">
          <AppIcon name="pin" />
          <span>{{ workspaceMenuMeta?.pinned ? t('取消置顶') : t('置顶工作区') }}</span>
        </button>
        <button role="menuitem" @click="handleWorkspaceAction('edit')">
          <AppIcon name="edit" />
          <span>{{ t('修改工作区') }}</span>
        </button>
        <div class="session-menu-divider" role="separator" />
        <button role="menuitem" @click="handleWorkspaceAction('archive')">
          <AppIcon name="archive" />
          <span>{{ workspaceMenuMeta?.archived ? t('取消归档') : t('归档工作区') }}</span>
        </button>
        <button role="menuitem" class="danger" @click="handleWorkspaceAction('delete')">
          <AppIcon name="trash" />
          <span>{{ t('删除工作区') }}</span>
        </button>
      </div>
    </Teleport>
    <MessageDialog
      :visible="Boolean(deleteTarget)"
      type="confirm"
      :title="t('删除会话')"
      :message="t('确定删除「{name}」吗？该操作无法撤销。', { name: deleteTarget?.title || t('新会话') })"
      @confirm="confirmDeleteSession"
      @cancel="deleteTarget = null"
      @close="deleteTarget = null"
    />
    <MessageDialog
      :visible="Boolean(workspaceDeleteTarget)"
      type="confirm"
      :title="t('删除工作区')"
      :message="
        t('确定删除「{name}」吗？其中的会话会移至「未指定工作区」。', {
          name: workspaceDeleteTarget?.name || t('工作区')
        })
      "
      @confirm="confirmDeleteWorkspace"
      @cancel="workspaceDeleteTarget = null"
      @close="workspaceDeleteTarget = null"
    />
    <MessageDialog
      :visible="Boolean(rollbackTarget)"
      type="confirm"
      :title="t('撤销本次修改')"
      :message="
        t('将把本次运行的 {count} 个文件恢复到修改前的状态，确定继续吗？', {
          count: rollbackTarget?.fileChanges?.length || 0
        })
      "
      @confirm="confirmRollback"
      @cancel="rollbackTarget = null"
      @close="rollbackTarget = null"
    />
    <Teleport to="body">
      <div v-if="workspaceDialogOpen" v-modal-shell="closeWorkspaceDialog" class="workspace-dialog-overlay">
        <div
          class="workspace-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="workspaceEditPath ? t('修改工作区') : t('添加工作区')"
        >
          <div class="workspace-dialog-head">
            <span class="workspace-dialog-title">{{ workspaceEditPath ? t('修改工作区') : t('添加工作区') }}</span>
            <button class="workspace-dialog-close" :title="t('关闭')" @click="closeWorkspaceDialog">
              <AppIcon name="close" />
            </button>
          </div>
          <div class="workspace-dialog-body">
            <div class="workspace-field">
              <span class="workspace-field-label">{{ t('项目目录') }} <span class="workspace-required">*</span></span>
              <div class="workspace-dir-row">
                <AppInput
                  class="workspace-dir-input"
                  :value="workspaceForm.path"
                  readonly
                  :placeholder="t('选择工作区对应的项目目录')"
                />
                <AppButton v-if="!workspaceEditPath" type="button" size="sm" @click="chooseWorkspaceDirectory">
                  {{ t('选择目录') }}
                </AppButton>
              </div>
            </div>
            <div class="workspace-field">
              <span class="workspace-field-label">{{ t('工作区名称') }} <span class="workspace-required">*</span></span>
              <AppInput
                v-model="workspaceForm.name"
                maxlength="40"
                :placeholder="t('例如：订单服务')"
                spellcheck="false"
              />
            </div>
            <div class="workspace-field">
              <span class="workspace-field-label">{{ t('工作区描述') }}</span>
              <AppTextarea
                v-model="workspaceForm.description"
                class="workspace-desc"
                rows="2"
                maxlength="120"
                :placeholder="t('一句话说明这个工作区的用途（可选）')"
              />
            </div>
            <div class="workspace-field">
              <span class="workspace-field-label">{{ t('图标') }}</span>
              <div class="workspace-icon-grid">
                <button
                  v-for="icon in WORKSPACE_ICONS"
                  :key="icon.id"
                  type="button"
                  class="workspace-icon-option"
                  :class="{ active: workspaceForm.icon === icon.id }"
                  :title="icon.id"
                  @click="workspaceForm.icon = icon.id"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path :d="icon.d" />
                  </svg>
                </button>
              </div>
            </div>
            <div class="workspace-field">
              <span class="workspace-field-label">{{ t('图标颜色') }}</span>
              <div class="workspace-color-row">
                <button
                  v-for="color in WORKSPACE_COLORS"
                  :key="color"
                  type="button"
                  class="workspace-color-option"
                  :class="{ active: workspaceForm.color === color }"
                  :style="{ '--swatch-color': color }"
                  :title="color"
                  @click="workspaceForm.color = color"
                />
              </div>
            </div>
            <p v-if="workspaceFormError" class="workspace-form-error">{{ workspaceFormError }}</p>
          </div>
          <div class="workspace-dialog-actions">
            <AppButton type="button" @click="closeWorkspaceDialog">{{ t('取消') }}</AppButton>
            <AppButton type="button" variant="primary" @click="submitWorkspace">
              {{ workspaceEditPath ? t('保存') : t('创建') }}
            </AppButton>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="branchDialogOpen" v-modal-shell="closeBranchDialog" class="branch-popover-backdrop">
        <div
          ref="branchPopoverRef"
          class="branch-popover"
          :style="branchPopoverStyle"
          role="dialog"
          aria-modal="true"
          :aria-label="t('切换 Git 分支')"
        >
          <div class="branch-popover-search">
            <AppInput
              v-model="branchDialogQuery"
              size="sm"
              type="text"
              prefix-icon="search"
              clearable
              :placeholder="t('搜索分支')"
              spellcheck="false"
            />
          </div>
          <div class="branch-popover-label">{{ t('本地分支') }}</div>
          <div v-if="branchDialogDirty" class="branch-dialog-alert">
            {{ t('当前有 {count} 个未提交文件，无法切换分支。请先提交或暂存。', { count: branchDialogChanges }) }}
          </div>
          <div v-else-if="branchDialogError" class="branch-dialog-alert">{{ branchDialogError }}</div>
          <div v-if="branchDialogLoading" class="branch-popover-empty">{{ t('读取分支中...') }}</div>
          <div v-else-if="branchDialogFiltered.length === 0" class="branch-popover-empty">
            {{ branchDialogError || t('没有可切换的本地分支') }}
          </div>
          <div v-else class="branch-popover-list">
            <button
              v-for="branch in branchDialogFiltered"
              :key="branch.name"
              type="button"
              class="branch-option"
              :class="{ 'is-current': branch.name === branchDialogCurrent }"
              :disabled="branch.name === branchDialogCurrent || branchDialogSwitching !== ''"
              @click="switchBranch(branch.name)"
            >
              <AppIcon name="branch" :size="14" />
              <span class="branch-option-name">{{ branch.name }}</span>
              <span v-if="branchDialogSwitching === branch.name" class="branch-option-tag">{{ t('切换中...') }}</span>
              <AppIcon v-else-if="branch.name === branchDialogCurrent" name="check" :size="14" />
            </button>
          </div>
          <div class="branch-popover-footer">
            <button
              v-if="!branchDialogNewBranchOpen"
              type="button"
              class="branch-new-trigger"
              @click="branchDialogNewBranchOpen = true"
            >
              <AppIcon name="plus" :size="14" />
              <span>{{ t('新建分支') }}</span>
            </button>
            <div v-else class="branch-new-row">
              <AppInput
                v-model="branchDialogNewBranchName"
                :placeholder="t('分支名称')"
                :disabled="branchDialogCreating"
                spellcheck="false"
                @keydown.enter="createBranch"
              />
              <AppButton type="button" size="sm" :disabled="branchDialogCreating" @click="createBranch">
                {{ branchDialogCreating ? t('创建中...') : t('创建') }}
              </AppButton>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      exclude-path="/chat"
      @close="sendMenu.show = false"
      @sent="onMessageSendDone"
    />
  </PageLayout>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { openSettings } from '@/ipc'
import { previewImage, useWorkOverview } from '@/composables'
import {
  MessageDialog,
  SendToMenu,
  SettingModelPicker,
  AppSelect,
  SplitHandle,
  PageLayout,
  AppButton,
  AppIcon,
  EmptyState,
  AppInput,
  AppTextarea,
  AppFilePicker
} from '@/components'
import { formatDurationMs } from '@shared/format'
import { WORKSPACE_ICONS } from '@/utils/workspaceIcons'
import ChatApprovalCard from './components/ChatApprovalCard.vue'
import WorkspaceHoverCard from './components/WorkspaceHoverCard.vue'
import RunTracePanel from './components/RunTracePanel.vue'
import MemoryPanel from './components/MemoryPanel.vue'
import TaskPanel from './components/TaskPanel.vue'
import CostPanel from './components/CostPanel.vue'
import SessionRail from './SessionRail.vue'
import MessageList from './MessageList.vue'
import { useChatView } from './composables/useChatView'

defineOptions({ name: 'Chat' })

const { openWorkOverview } = useWorkOverview()

const branchPopoverRef = ref(null)
let branchTriggerRect = null
let branchResizeObserver = null

function positionBranchPopover() {
  const panel = branchPopoverRef.value
  if (!panel || !branchTriggerRect) return
  const margin = 8
  const gap = 8
  const width = 300
  const height = panel.offsetHeight || panel.getBoundingClientRect().height
  const spaceBelow = window.innerHeight - branchTriggerRect.bottom - gap - margin
  const spaceAbove = branchTriggerRect.top - gap - margin
  const flipUp = spaceBelow < height && spaceAbove > spaceBelow
  const maxHeight = Math.max(160, Math.min(420, flipUp ? spaceAbove : spaceBelow))
  const left = Math.min(Math.max(margin, branchTriggerRect.left), window.innerWidth - width - margin)
  const top = flipUp
    ? Math.max(margin, branchTriggerRect.top - Math.min(height, maxHeight) - gap)
    : branchTriggerRect.bottom + gap
  const nextStyle = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${width}px`,
    maxHeight: `${Math.round(maxHeight)}px`
  }
  if (JSON.stringify(nextStyle) !== JSON.stringify(branchPopoverStyle.value)) {
    branchPopoverStyle.value = nextStyle
  }
}

function onBranchTrigger(event) {
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  if (rect) {
    branchTriggerRect = { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
    branchPopoverStyle.value = {
      top: `${Math.round(rect.bottom + 8)}px`,
      left: `${Math.round(rect.left)}px`,
      width: '300px'
    }
  }
  openBranchDialog()
}

onBeforeUnmount(() => {
  branchResizeObserver?.disconnect()
  branchResizeObserver = null
  branchTriggerRect = null
})

const {
  activateLocalModel,
  approvalMode,
  approvalModeOptions,
  atBottom,
  attachments,
  attachMenuOpen,
  cacheDisplay,
  cacheHitPercent,
  cancelEditMessage,
  cancelEditTitle,
  canSend,
  chatModelOptions,
  chatSidebarCollapsed,
  chatSidebarResizing,
  chatSidebarWidth,
  chatTab,
  chooseFiles,
  chooseImages,
  chooseModelValue,
  chooseReasoningLevel,
  chooseWorkspaceDirectory,
  closeRailMenus,
  closeWorkspaceDialog,
  collapseChatSidebar,
  collapsedGroups,
  commandMenuOpen,
  composerPlaceholder,
  compressBusy,
  compressNow,
  confirmDeleteSession,
  confirmDeleteWorkspace,
  confirmRollback,
  contextPanelOpen,
  contextPanelWidth,
  contextPercent,
  contextRingStyle,
  contextState,
  contextSummaryOpen,
  contextTokens,
  contextWindowSize,
  copyMessage,
  costDisplay,
  createNewChat,
  createWorkspaceChat,
  currentMessages,
  currentProvider,
  currentSession,
  currentSessionId,
  deleteTarget,
  editingMessageIndex,
  editingSessionId,
  editingTitle,
  emptyWorkspaceLabel,
  expandChatSidebar,
  expandedSections,
  fileInput,
  formatDateTime,
  formatRunClock,
  formatTime,
  formatTokens,
  generationMs,
  handleContinue,
  handleMessagesScroll,
  handleRetryRun,
  handleRetryStep,
  handleSessionAction,
  handleWorkspaceAction,
  hasCacheData,
  hasCostData,
  hasCurrentApiKey,
  hasRateData,
  hasUsageData,
  hideQuestionTip,
  hoveredQuestion,
  imageInput,
  inputRef,
  inputText,
  insertCommandTemplate,
  isResizingContext,
  isSectionCollapsed,
  jumpToQuestion,
  loading,
  loadEarlierMessages,
  localModeActionTitle,
  localModeBadge,
  localModeBusy,
  localModeHint,
  localPureMode,
  menuSession,
  messageListRef,
  messagesLoading,
  modelMenuOpen,
  modelSupportsImage,
  modelSupportsThinking,
  onChatSidebarKeydown,
  onChatTabKeydown,
  onComposerKeydown,
  onComposerPaste,
  onFilePicked,
  onImagePicked,
  onMessageSendDone,
  onRailMore,
  openKnowledgePage,
  openMessageSendMenu,
  openRunSettings,
  openRunTrace,
  openSource,
  openWorkspaceDialog,
  openWorkspaceRoot,
  pauseResponse,
  pendingApprovals,
  pickWorkspace,
  questionList,
  questionRail,
  questions,
  questionTipTop,
  railMoreOpen,
  rateDisplay,
  reasoningLevelLabel,
  reasoningLevels,
  remainingContextTokens,
  removeAttachment,
  requestRollback,
  resizeInput,
  respondApproval,
  rollbackBusy,
  rollbackTarget,
  router,
  runPhase,
  runDeadline,
  runElapsedMs,
  runNearLimit,
  saveEditTitle,
  scrollToLatest,
  selectableProviders,
  selectedModelLabel,
  selectedModelValue,
  sessions,
  createTaskFromTemplate,
  selectSession,
  sendMenu,
  sendMessage,
  sendResource,
  sessionCachedTokens,
  sessionCallCount,
  sessionCompletionTokens,
  sessionMenu,
  sessionPromptTokens,
  sessionSearch,
  sessionSearchOpen,
  sessionTokenRate,
  sessionTokenTotal,
  sessionToolRuns,
  sessionUsageEstimated,
  showArchived,
  showKeyWarning,
  showQuestionTip,
  showUsage,
  sourceTypeLabel,
  startChatSidebarResize,
  startContextResize,
  startEditMessage,
  starterPrompts,
  stopResponse,
  submitWorkspace,
  suppressAutoScroll,
  switchChatTab,
  thinkingMode,
  toggleCommandMenu,
  toggleContextPanel,
  toggleGroup,
  toggleLocalPureMode,
  toggleModelMenu,
  toggleSection,
  toggleSectionCollapsed,
  toggleSessionMenu,
  toggleSessionSearch,
  toggleUsageDetail,
  toggleWorkspaceMenu,
  totalDisplay,
  traceFocusId,
  tracePanelKey,
  updateAgentTask,
  turnCount,
  unCachedTokens,
  usageDetail,
  useStarter,
  visibleItems,
  WORKSPACE_COLORS,
  workspaceArtifacts,
  workspaceDeleteTarget,
  workspaceDescription,
  workspaceDialogOpen,
  workspaceEditPath,
  workspaceForm,
  workspaceFormError,
  workspaceGroups,
  workspaceIconColor,
  workspaceIconId,
  workspaceIconPath,
  workspaceInfo,
  workspaceInfoLoading,
  branchDialogOpen,
  branchDialogLoading,
  branchDialogCurrent,
  branchDialogDirty,
  branchDialogChanges,
  branchDialogError,
  branchDialogSwitching,
  branchPopoverStyle,
  branchDialogQuery,
  branchDialogFiltered,
  branchDialogCreating,
  branchDialogNewBranchOpen,
  branchDialogNewBranchName,
  openBranchDialog,
  closeBranchDialog,
  switchBranch,
  createBranch,
  workspaceLabel,
  workspaceMenu,
  workspaceMenuMeta,
  workspaceSectionOpen,
  workspaceSources,
  workspaceSubagents,
  workspaceToolRuns,
  workspaceWebPages
} = useChatView()

watch(branchDialogOpen, async (open) => {
  branchResizeObserver?.disconnect()
  branchResizeObserver = null
  if (!open) return
  await nextTick()
  positionBranchPopover()
  const panel = branchPopoverRef.value
  if (panel && typeof ResizeObserver !== 'undefined') {
    branchResizeObserver = new ResizeObserver(() => positionBranchPopover())
    branchResizeObserver.observe(panel)
  }
})

function subagentOutputPreview(value) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  return text.length > 120 ? `${text.slice(0, 120)}…` : text
}
</script>

<style src="./styles/chat.css"></style>
