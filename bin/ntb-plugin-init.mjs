#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

// 与 src/shared/pluginBundle.ts 保持一致；bin 不依赖 TS 源码，保证宿主 Node 直接执行
const PLUGIN_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/

const USAGE = '用法：ntb-plugin <目录> [--name 插件名] [--force] [--help]'

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

function pluginManifest(name) {
  return {
    name,
    version: '0.1.0',
    apiVersion: 4,
    description: '我的 NToolBox 插件',
    author: '',
    permissions: ['commands'],
    commands: [
      {
        id: 'open-json',
        title: '打开 JSON 解析',
        subtitle: '示例命令：跳转到内置工具',
        action: 'navigate',
        target: '/json-parser'
      }
    ]
  }
}

function readme(name) {
  return `# ${name}

NToolBox 插件脚手架。

## 结构

- \`plugin.json\`：插件清单（apiVersion 与 permissions 声明插件 API 版本和所需能力；commands / templates / connectors / sandbox / panels 至少包含一项）
- 安装：打开 NToolBox → 扩展管理 → 从文件夹安装，选择本目录

## 下一步

1. 修改 \`plugin.json\` 的 commands，target 可用工具路径（如 \`/chat\`、\`/database\`）。
2. 如需模板，添加 \`templates\` 数组（id、name、category、content）。
3. 如需连接器，添加 \`connectors\`（MCP server 配置）。
4. 如需只读说明面板，添加 \`panels\` 数组（id、title、content），并在 permissions 中声明 panels。
5. 如需图片上传 Provider 预设，添加 \`providers\` 数组（id、kind=image-host、name、url、field 等），并在 permissions 中声明 providers。
6. 清单字段与校验规则见 \`src/shared/pluginBundle.ts\`。

> 该文件由 \`ntb-plugin\` 生成。
`
}

export function createPluginScaffold(targetDir, options = {}) {
  const directory = typeof targetDir === 'string' ? targetDir.trim() : ''
  if (!directory) throw new Error('请提供目标目录')
  const resolved = path.resolve(directory)
  const explicitName = typeof options.name === 'string' ? options.name.trim() : ''
  const name = explicitName || slugify(path.basename(resolved))
  if (!PLUGIN_NAME_PATTERN.test(name)) {
    throw new Error('插件名仅允许小写字母、数字和连字符，且必须以字母或数字开头（最长 32 位）')
  }

  fs.mkdirSync(resolved, { recursive: true })
  const manifestPath = path.join(resolved, 'plugin.json')
  if (fs.existsSync(manifestPath) && options.force !== true) {
    throw new Error(`目录中已存在 plugin.json：${manifestPath}（使用 --force 覆盖）`)
  }

  const files = [
    { path: manifestPath, content: `${JSON.stringify(pluginManifest(name), null, 2)}\n` },
    { path: path.join(resolved, 'README.md'), content: readme(name) }
  ]
  for (const file of files) {
    fs.writeFileSync(file.path, file.content, 'utf8')
  }
  return { directory: resolved, name, files: files.map((file) => file.path) }
}

function parseArgs(argv) {
  const options = { name: '', force: false, help: false }
  const positional = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--force') {
      options.force = true
      continue
    }
    if (arg === '--name') {
      options.name = argv[index + 1] || ''
      index += 1
      continue
    }
    if (arg.startsWith('--name=')) {
      options.name = arg.slice('--name='.length)
      continue
    }
    positional.push(arg)
  }
  return { options, positional }
}

function main() {
  const { options, positional } = parseArgs(process.argv.slice(2))
  if (options.help || !positional.length) {
    process.stdout.write(`${USAGE}\n`)
    return options.help ? 0 : 2
  }
  try {
    const result = createPluginScaffold(positional[0], options)
    process.stdout.write(`已创建插件 ${result.name}：${result.directory}\n`)
    for (const file of result.files) process.stdout.write(`  ${file}\n`)
    return 0
  } catch (error) {
    process.stderr.write(`错误：${error.message}\n`)
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
