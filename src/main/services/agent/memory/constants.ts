const LEGACY_GLOBAL_FILE = 'global.json'
const LEGACY_PROJECTS_FILE = 'projects.json'
const KNOWLEDGE_FILE = 'knowledge.json'
const GLOBAL_DIR_NAME = 'global'
const PROJECT_DIR_SEGMENTS = ['.ntoolbox', 'memory']
const MIGRATED_SUFFIX = '.migrated'
const MAX_ENTRIES = 200
const MAX_CONTENT_LENGTH = 4000
const MAX_TAGS = 8
const MAX_TAG_LENGTH = 24
const MAX_PROMPT_CHARS = 6000
const MAX_PROMPT_SCOPE_CHARS = 2400
const MAX_PROMPT_ENTRY_CHARS = 400
const MAX_PROMPT_ENTRIES_PER_SCOPE = 10
const MAX_KNOWLEDGE_SOURCES = 50
const MAX_KNOWLEDGE_FILES = 600
const MAX_KNOWLEDGE_FILE_BYTES = 512 * 1024
const MAX_KNOWLEDGE_DEPTH = 8
const MAX_KNOWLEDGE_INDEX_BYTES = 64 * 1024 * 1024
const MAX_EXCERPT_LENGTH = 320
const MEMORY_SIMILARITY_THRESHOLD = 0.82
const MEMORY_SEARCH_DEFAULT_LIMIT = 8

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  'out',
  'release',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  'vendor',
  '__pycache__',
  '.idea',
  '.vscode'
])

const INDEXABLE_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'mdx',
  'json',
  'jsonc',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'vue',
  'css',
  'scss',
  'less',
  'html',
  'htm',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'conf',
  'cfg',
  'properties',
  'env',
  'sql',
  'py',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'php',
  'rb',
  'swift',
  'sh',
  'bash',
  'zsh',
  'ps1',
  'bat',
  'log',
  'csv',
  'tsv',
  'gradle'
])

const INDEXABLE_NAMES = new Set(['dockerfile', 'makefile', 'readme', 'license', 'changelog'])

const CJK_STOP_TOKENS = new Set([
  '如何',
  '怎么',
  '什么',
  '为什',
  '哪些',
  '可以',
  '一个',
  '这个',
  '那个',
  '请问',
  '帮我',
  '告诉',
  '一下',
  '是否',
  '需要',
  '现在',
  '我们',
  '你们',
  '他们',
  '以及',
  '还是',
  '就是',
  '没有'
])

const SENSITIVE_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*[^\s,;]{4,}/i,
  /(?:密码|口令|密钥|令牌)\s*[:=：]\s*\S{4,}/
]

export const KNOWLEDGE_FILE_EXTENSIONS = Object.freeze([...INDEXABLE_EXTENSIONS].sort())
export { MAX_KNOWLEDGE_SOURCES, MAX_CONTENT_LENGTH }

export {
  LEGACY_GLOBAL_FILE,
  LEGACY_PROJECTS_FILE,
  KNOWLEDGE_FILE,
  GLOBAL_DIR_NAME,
  PROJECT_DIR_SEGMENTS,
  MIGRATED_SUFFIX,
  MAX_ENTRIES,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MAX_PROMPT_CHARS,
  MAX_PROMPT_SCOPE_CHARS,
  MAX_PROMPT_ENTRY_CHARS,
  MAX_PROMPT_ENTRIES_PER_SCOPE,
  MAX_KNOWLEDGE_FILES,
  MAX_KNOWLEDGE_FILE_BYTES,
  MAX_KNOWLEDGE_DEPTH,
  MAX_KNOWLEDGE_INDEX_BYTES,
  MAX_EXCERPT_LENGTH,
  MEMORY_SIMILARITY_THRESHOLD,
  MEMORY_SEARCH_DEFAULT_LIMIT,
  IGNORED_DIRS,
  INDEXABLE_EXTENSIONS,
  INDEXABLE_NAMES,
  CJK_STOP_TOKENS,
  SENSITIVE_PATTERNS
}
