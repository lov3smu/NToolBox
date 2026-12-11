import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

interface Counts {
  files: number
  cases: number
}

interface DocPattern {
  file: string
  pattern: RegExp
  describe: string
}

const DOC_PATTERNS: DocPattern[] = [
  { file: 'README.md', pattern: /(\d+) 个文件 \/ (\d+) 个用例/g, describe: '命令说明' },
  { file: 'README.md', pattern: /(\d+) 文件 \/ (\d+) 用例/g, describe: '目录结构' },
  { file: 'README.en.md', pattern: /(\d+) files \/ (\d+) cases/g, describe: 'command notes & project tree' },
  { file: '.agents/rules/testing.md', pattern: /当前 (\d+) 个测试文件 \/ (\d+) 项/g, describe: '测试规范' },
  { file: 'AGENTS.md', pattern: /\((\d+) files, (\d+) cases\)/g, describe: 'test suite' }
]

function parseArgs(argv: string[]) {
  const options = { report: '', update: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--update') {
      options.update = true
    } else if (arg === '--report') {
      options.report = argv[index + 1] || ''
      index += 1
    } else if (arg.startsWith('--report=')) {
      options.report = arg.slice('--report='.length)
    }
  }
  return options
}

function runVitest(): string {
  const output = path.join(os.tmpdir(), `ntoolbox-vitest-report-${process.pid}.json`)
  const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs')
  if (!fs.existsSync(vitest)) {
    console.error('未找到本地 vitest，请先安装依赖（npm ci）')
    process.exit(1)
  }
  const result = spawnSync(
    process.execPath,
    [vitest, 'run', '--reporter=default', '--reporter=json', `--outputFile=${output}`],
    { cwd: root, stdio: 'inherit' }
  )
  if (result.status !== 0) {
    console.error(`测试未全部通过（退出码 ${result.status}），无法校验文档中的用例数`)
    process.exit(1)
  }
  return output
}

function readCounts(reportPath: string, cleanup: boolean): Counts {
  if (!fs.existsSync(reportPath)) {
    console.error(`未找到测试报告：${reportPath}`)
    process.exit(1)
  }
  try {
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    if (report.success !== true) {
      console.error('测试报告显示存在失败用例，请先修复测试')
      process.exit(1)
    }
    const files = Array.isArray(report.testResults) ? report.testResults.length : 0
    const cases = Number(report.numTotalTests) || 0
    if (!files || !cases) {
      console.error(`测试报告为空或格式不符：文件 ${files} / 用例 ${cases}`)
      process.exit(1)
    }
    return { files, cases }
  } finally {
    if (cleanup) fs.rmSync(reportPath, { force: true })
  }
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length
}

function replaceMatch(match: string, files: string, cases: string, counts: Counts): string {
  let output = match
  let searchFrom = 0
  for (const [oldValue, newValue] of [
    [files, String(counts.files)],
    [cases, String(counts.cases)]
  ]) {
    const at = output.indexOf(oldValue, searchFrom)
    if (at < 0) return match
    output = output.slice(0, at) + newValue + output.slice(at + oldValue.length)
    searchFrom = at + newValue.length
  }
  return output
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  const generated = !options.report
  const reportPath = options.report ? path.resolve(options.report) : runVitest()
  const counts = readCounts(reportPath, generated)
  const actual = `${counts.files} 个文件 / ${counts.cases} 个用例`

  const mismatches: string[] = []
  const missing: string[] = []
  for (const entry of DOC_PATTERNS) {
    const docPath = path.join(root, entry.file)
    if (!fs.existsSync(docPath)) {
      missing.push(`${entry.file} 不存在`)
      continue
    }
    let text = fs.readFileSync(docPath, 'utf8')
    const matches = [...text.matchAll(entry.pattern)]
    if (matches.length === 0) {
      missing.push(`${entry.file} 缺少「${entry.describe}」用例数标记`)
      continue
    }
    for (const match of matches) {
      const [files, cases] = [match[1], match[2]]
      if (files === String(counts.files) && cases === String(counts.cases)) continue
      const line = lineOf(text, match.index)
      if (options.update) {
        text = text.replace(match[0], replaceMatch(match[0], files, cases, counts))
        mismatches.push(`${entry.file}:${line} 已更新为 ${actual}`)
      } else {
        mismatches.push(`${entry.file}:${line} 记录 ${files} 个文件 / ${cases} 个用例，实际 ${actual}`)
      }
    }
    if (options.update) fs.writeFileSync(docPath, text)
  }

  for (const message of mismatches) console.log(message)
  if (missing.length > 0) {
    for (const message of missing) console.error(message)
    process.exit(1)
  }
  if (mismatches.length > 0 && !options.update) {
    console.error(`文档用例数与实际不一致（实际 ${actual}），运行 npm run check:docs -- --update 可自动同步`)
    process.exit(1)
  }
  console.log(`文档用例数一致：${actual}`)
}

main()
