import { SETTINGS_TAB_ITEMS } from '@shared/settingsTabs'
import { DATABASE_EDITOR_THEME_OPTIONS } from '@shared/databaseEditor'
import { BACKGROUND_BLUR_LIMIT, BACKGROUND_OPACITY_LIMIT } from '@/utils/theme'
import { t } from '@/i18n'

export function toSelectOptions(options) {
  return options.map((option) => ({ ...option, value: String(option.value) }))
}

export const menuItems = SETTINGS_TAB_ITEMS.map((item) => ({
  id: item.id,
  keywords: item.keywords || '',
  get text() {
    return t(item.label)
  }
}))

// Old deep links (settings windows opened before the rename) keep working.
const TAB_ALIASES = {
  'database-editor': 'database-client',
  database: 'sql-generator',
  scripttype: 'sql-generator',
  mcp: 'extensions'
}

export function resolveTabId(tab) {
  return TAB_ALIASES[tab] || tab
}

export const tabMeta = {
  general: {
    get title() {
      return t('通用')
    },
    get description() {
      return t('管理界面语言、启动与窗口行为、系统通知以及剪贴板历史。')
    }
  },
  appearance: {
    get title() {
      return t('外观')
    },
    get description() {
      return t('选择主题模式、配色方案与字体大小，界面会随系统明暗设置自动适配。')
    }
  },
  api: {
    get title() {
      return t('模型')
    },
    get description() {
      return t('管理已添加的模型服务商，可编辑密钥、自定义地址与模型目录；未配置的服务商可通过顶部添加区块添加。')
    }
  },
  assistant: {
    get title() {
      return t('AI 助手')
    },
    get description() {
      return t('定义助手的人设与回答风格，设置采样参数、分场景模型、上下文压缩、Agent 运行与工具审批策略。')
    }
  },
  network: {
    get title() {
      return t('网络')
    },
    get description() {
      return t('配置代理、类型镜像源与更新检查地址；更改会自动保存并对后续联网请求生效。')
    }
  },
  'database-client': {
    get title() {
      return t('数据库客户端')
    },
    get description() {
      return t('设置查询分页、刷新轮询、数据传输、安全审计与编辑器偏好。')
    }
  },
  'sql-generator': {
    get title() {
      return t('SQL 脚本生成')
    },
    get description() {
      return t('配置脚本存储路径、开发者信息、默认编辑器以及可选的数据库与脚本类型。')
    }
  },
  'image-hosting': {
    get title() {
      return t('图床配置')
    },
    get description() {
      return t('配置上传使用的图床服务、单文件大小与历史记录上限。')
    }
  },
  shortcuts: {
    get title() {
      return t('快捷键')
    },
    get description() {
      return t('配置打开设置窗口、聊天发送、数据库执行查询与全局搜索的快捷键。')
    }
  },
  modules: {
    get title() {
      return t('工具模块')
    },
    get description() {
      return t('启用或禁用工具页与对应模块；禁用后导航、路由与模块后端入口会一起撤下。')
    }
  },
  storage: {
    get title() {
      return t('存储')
    },
    get description() {
      return t('查看本地数据库与数据表占用，整理碎片空间，并按会话清理消息历史。')
    }
  },
  about: {
    get title() {
      return t('关于软件')
    },
    get description() {
      return t('查看版本信息、项目动态与更新入口。')
    }
  }
}

export const themeOptions = [
  {
    value: 'system',
    icon: 'monitor',
    get label() {
      return t('跟随系统')
    }
  },
  {
    value: 'light',
    icon: 'sun',
    get label() {
      return t('明亮')
    }
  },
  {
    value: 'dark',
    icon: 'moon',
    get label() {
      return t('暗黑')
    }
  }
]

export const themeStyleOptions = [
  {
    value: 'sapphire',
    get label() {
      return t('蓝宝石')
    },
    swatch: { accent: '#2f5fd0', surface: '#fbfcff', app: '#e9eff9', sidebar: '#1d3557' }
  },
  {
    value: 'forest',
    get label() {
      return t('森林')
    },
    swatch: { accent: '#2f7d5c', surface: '#fbfdfb', app: '#ebf2ed', sidebar: '#23493a' }
  },
  {
    value: 'mint',
    get label() {
      return t('薄荷')
    },
    swatch: { accent: '#0e9c88', surface: '#fbfefd', app: '#e9f4f1', sidebar: '#16443d' }
  },
  {
    value: 'bee',
    get label() {
      return t('蜜蜂')
    },
    swatch: { accent: '#b77900', surface: '#fffdf7', app: '#f7f0dc', sidebar: '#4a3a14' }
  },
  {
    value: 'parchment',
    get label() {
      return t('羊皮纸')
    },
    swatch: { accent: '#9c6a3c', surface: '#fbf7ee', app: '#f0e8d6', sidebar: '#4a3726' }
  }
]

export const fontSizeOptions = [
  {
    value: 'small',
    get label() {
      return t('小')
    }
  },
  {
    value: 'medium',
    get label() {
      return t('标准')
    }
  },
  {
    value: 'large',
    get label() {
      return t('大')
    }
  },
  {
    value: 'xlarge',
    get label() {
      return t('特大')
    }
  }
]

export const fontFamilyOptions = [
  {
    value: 'sans',
    icon: 'align-left',
    get label() {
      return t('无衬线')
    }
  },
  {
    value: 'serif',
    icon: 'book-open',
    get label() {
      return t('衬线')
    }
  }
]

export const contentWidthOptions = [
  {
    value: 'standard',
    icon: 'layout-grid',
    get label() {
      return t('标准')
    }
  },
  {
    value: 'wide',
    icon: 'maximize',
    get label() {
      return t('宽')
    }
  }
]

export const backgroundSizeOptions = [
  {
    value: 'cover',
    icon: 'maximize',
    get label() {
      return t('填充')
    }
  },
  {
    value: 'contain',
    icon: 'layout-two',
    get label() {
      return t('适应')
    }
  },
  {
    value: 'stretch',
    icon: 'columns',
    get label() {
      return t('拉伸')
    }
  },
  {
    value: 'center',
    icon: 'table',
    get label() {
      return t('居中')
    }
  },
  {
    value: 'tile',
    icon: 'layout-grid',
    get label() {
      return t('平铺')
    }
  }
]

export const backgroundOpacityRange = BACKGROUND_OPACITY_LIMIT
export const backgroundBlurRange = BACKGROUND_BLUR_LIMIT

export const databaseEditorOptions = [
  {
    key: 'line_numbers',
    get label() {
      return t('显示行号')
    },
    get description() {
      return t('在编辑区左侧展示行号')
    }
  },
  {
    key: 'run_button',
    get label() {
      return t('显示左侧执行按钮')
    },
    get description() {
      return t('每条语句左侧显示 ▶ 按钮，可直接执行该语句')
    }
  },
  {
    key: 'statement_outline',
    get label() {
      return t('显示当前语句外框线')
    },
    get description() {
      return t('用外框线标出光标所在的 SQL 语句')
    }
  },
  {
    key: 'active_line',
    get label() {
      return t('高亮当前行')
    },
    get description() {
      return t('突出显示光标所在行')
    }
  },
  {
    key: 'word_wrap',
    get label() {
      return t('自动换行')
    },
    get description() {
      return t('较长的 SQL 在编辑区内折行显示')
    }
  },
  {
    key: 'autocomplete',
    get label() {
      return t('自动补全')
    },
    get description() {
      return t('输入时提示表名、字段、函数与代码片段')
    }
  },
  {
    key: 'diagnostics',
    get label() {
      return t('SQL 语义诊断')
    },
    get description() {
      return t('检测未知表、未知字段与歧义字段并给出警告')
    }
  },
  {
    key: 'hover_ddl',
    get label() {
      return t('悬浮表名展示 DDL')
    },
    get description() {
      return t('鼠标悬停表名时显示建表语句')
    }
  }
]

export const databaseEditorThemes = DATABASE_EDITOR_THEME_OPTIONS

export function swatchStyle(swatch) {
  return {
    '--swatch-accent': swatch.accent,
    '--swatch-surface': swatch.surface,
    '--swatch-app': swatch.app,
    '--swatch-sidebar': swatch.sidebar
  }
}
