import { t } from '@/i18n'

// Built-in view modes, AI writing presets and the demo document shown on first open.

export const PREFS_KEY = 'ntb_wechat_prefs'

export const VIEW_MODES = [
  {
    id: 'split',
    get label() {
      return t('分栏')
    }
  },
  {
    id: 'editor',
    get label() {
      return t('编辑')
    }
  },
  {
    id: 'preview',
    get label() {
      return t('预览')
    }
  }
]

export const AI_ACTIONS = [
  {
    id: 'polish',
    get label() {
      return t('润色')
    },
    instruction: '请润色以下 Markdown 内容，保持原有结构与 Markdown 语法，直接输出润色后的内容，不要解释。'
  },
  {
    id: 'title',
    get label() {
      return t('生成标题')
    },
    instruction: '请为以下 Markdown 文章生成 5 个适合公众号的标题，每行一个，不要编号，不要解释。'
  },
  {
    id: 'summary',
    get label() {
      return t('生成摘要')
    },
    instruction: '请为以下 Markdown 文章生成不超过 120 字的公众号摘要，直接输出摘要，不要解释。'
  },
  {
    id: 'continue',
    get label() {
      return t('续写')
    },
    instruction: '请基于以下 Markdown 内容自然续写 2-3 段，保持原有风格与 Markdown 语法，直接输出续写内容。'
  },
  {
    id: 'translate',
    get label() {
      return t('译为英文')
    },
    instruction: '请将以下 Markdown 内容翻译成英文，保留 Markdown 结构与代码块，直接输出译文。'
  },
  {
    id: 'custom',
    get label() {
      return t('自定义')
    },
    instruction: ''
  }
]

export const EXAMPLE = [
  t('# 公众号文章排版工具'),
  '',
  t(
    '把 Markdown 变成可以直接粘贴到公众号的排版稿，**主题、字号、行高与强调色**都能实时调整。参考 [doocs/md](https://github.com/doocs/md) 的实现。'
  ),
  '',
  '[TOC]',
  '',
  t('## 为什么需要内联样式'),
  '',
  t('公众号编辑器会过滤外部样式表，因此这里把颜色、间距与边框全部写入元素的内联 `style`，复制后排版不会丢失。'),
  '',
  '> [!TIP]',
  t('> 点击右上角「复制到公众号」，再到公众号后台正文区域粘贴即可。'),
  '',
  t('## 引用与链接'),
  '',
  t('> 这是一段普通引用，用于演示引用背景色与内边距设置。'),
  '',
  '> [!WARNING]',
  t('> Mermaid 与 PlantUML 需要联网渲染；本地图片以 Base64 内嵌。'),
  '',
  t('## 数学公式'),
  '',
  t('行内公式 $E = mc^2$，块级公式：'),
  '',
  '$$',
  '\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
  '$$',
  '',
  t('## 图表'),
  '',
  '```mermaid',
  'graph LR',
  t('  A[Markdown] --> B[渲染]'),
  t('  B --> C[复制到公众号]'),
  '```',
  '',
  t('## 代码高亮'),
  '',
  '```js',
  'export function formatTitle(title) {',
  '  return `## ${title}`',
  '}',
  '```',
  '',
  t('## 扩展语法'),
  '',
  t('==高亮==、++下划线++、~波浪线~、^上标^、~~删除线~~，以及注音：[漢字]^(かんじ)。'),
  '',
  t('- [x] 已完成的待办'),
  t('- [ ] 待完成的待办'),
  '',
  t('| 能力 | 说明 |'),
  '| --- | --- |',
  t('| 实时预览 | 编辑器与公众号样式同步 |'),
  t('| 主题切换 | 多套配色一键切换 |'),
  t('| 富文本复制 | 保留完整内联样式 |'),
  '',
  t('脚注示例[^1]。'),
  '',
  t('[^1]: 这是脚注内容，会自动追加到文章末尾。'),
  '',
  t('最后，把文章粘贴到公众号后按需微调即可。')
].join('\n')
