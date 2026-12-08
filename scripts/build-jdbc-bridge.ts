import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = path.join(root, 'resources', 'jdbc')
const sourceFile = path.join(sourceDir, 'NtbJdbcBridge.java')
const javacName = process.platform === 'win32' ? 'javac.exe' : 'javac'
const javac = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', javacName) : javacName

const result = spawnSync(
  javac,
  ['-encoding', 'UTF-8', '-source', '1.8', '-target', '1.8', '-Xlint:-options', '-d', sourceDir, sourceFile],
  { stdio: 'inherit' }
)

if (result.error) {
  console.error('未找到 javac。请安装 JDK 8+ 并将 javac 加入 PATH，或设置 JAVA_HOME。')
  process.exit(1)
}

process.exit(result.status ?? 1)
