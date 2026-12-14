// 缺失时通过 npx 自动获取并运行的 npm CLI 白名单（命令名 → 包名 / 可执行文件名）
export const RUN_COMMAND_AUTO_INSTALL_PACKAGES = Object.freeze({
  tsc: Object.freeze({ package: 'typescript', bin: 'tsc' }),
  eslint: Object.freeze({ package: 'eslint', bin: 'eslint' }),
  prettier: Object.freeze({ package: 'prettier', bin: 'prettier' }),
  vitest: Object.freeze({ package: 'vitest', bin: 'vitest' }),
  jest: Object.freeze({ package: 'jest', bin: 'jest' })
})

export function getRunCommandAutoInstallPackage(name) {
  const key = typeof name === 'string' ? name.trim().toLowerCase() : ''
  return Object.prototype.hasOwnProperty.call(RUN_COMMAND_AUTO_INSTALL_PACKAGES, key)
    ? RUN_COMMAND_AUTO_INSTALL_PACKAGES[key]
    : null
}
