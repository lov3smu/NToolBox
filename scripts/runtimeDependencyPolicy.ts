// Main/preload Rollup externals are runtime-boundary declarations: packages listed
// here must be available from the packaged app, not only from the build toolchain.
export const MAIN_RUNTIME_EXTERNALS = Object.freeze([
  'electron',
  'electron-log',
  'electron-updater',
  'better-sqlite3',
  'fs',
  'path',
  'child_process',
  'crypto',
  'stream',
  'events',
  'util',
  'os',
  'mysql2',
  'ioredis',
  'node-pty',
  'docx',
  'exceljs',
  'pptxgenjs'
])

export const PRELOAD_RUNTIME_EXTERNALS = Object.freeze(['electron'])

// Electron itself is supplied by the Electron runtime in packaged apps.
// Keep it in devDependencies for local/build tooling, but do not require it as
// an ordinary production npm dependency.
export const ELECTRON_PROVIDED_PACKAGES = Object.freeze(['electron'])
