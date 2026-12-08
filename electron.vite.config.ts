import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import fs from 'fs'
import ts from 'typescript'

const copySplashAssetsPlugin = () => {
  return {
    name: 'copy-splash-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/assets/icon.png') {
          const iconPath = resolve(__dirname, 'resources/icon.png')
          if (fs.existsSync(iconPath)) {
            const content = fs.readFileSync(iconPath)
            res.setHeader('Content-Type', 'image/png')
            res.end(content)
            return
          }
        }
        next()
      })
    },
    closeBundle() {
      const outRenderer = resolve(__dirname, 'out/renderer')
      const outAssets = resolve(outRenderer, 'assets')

      if (!fs.existsSync(outAssets)) {
        fs.mkdirSync(outAssets, { recursive: true })
      }

      const iconSrc = resolve(__dirname, 'resources/icon.png')
      if (fs.existsSync(iconSrc)) {
        fs.copyFileSync(iconSrc, resolve(outAssets, 'icon.png'))
        console.log('Copied resources/icon.png to out/renderer/assets/icon.png')
      }

      const splashSrc = resolve(__dirname, 'src/renderer/splash.html')
      if (fs.existsSync(splashSrc)) {
        fs.copyFileSync(splashSrc, resolve(outRenderer, 'splash.html'))
        console.log('Copied src/renderer/splash.html to out/renderer/splash.html')
      }
    }
  }
}

const copySkillsPlugin = () => {
  return {
    name: 'copy-skills',
    closeBundle() {
      const skillsSrc = resolve(__dirname, 'src/main/skills')
      const skillsOut = resolve(__dirname, 'out/skills')

      if (!fs.existsSync(skillsOut)) {
        fs.mkdirSync(skillsOut, { recursive: true })
      }

      const copyDir = (src, dest) => {
        if (!fs.existsSync(dest)) {
          fs.mkdirSync(dest, { recursive: true })
        }
        const entries = fs.readdirSync(src, { withFileTypes: true })
        for (const entry of entries) {
          const srcPath = resolve(src, entry.name)
          const destPath = resolve(dest, entry.name)
          if (entry.isDirectory()) {
            copyDir(srcPath, destPath)
          } else if (entry.name.endsWith('.ts')) {
            const source = fs.readFileSync(srcPath, 'utf8')
            const { outputText } = ts.transpileModule(source, {
              fileName: entry.name,
              compilerOptions: {
                target: ts.ScriptTarget.ES2022,
                module: ts.ModuleKind.ESNext,
                esModuleInterop: true
              }
            })
            fs.writeFileSync(resolve(dest, entry.name.replace(/\.ts$/, '.js')), outputText)
          } else {
            fs.copyFileSync(srcPath, destPath)
          }
        }
      }

      if (fs.existsSync(skillsSrc)) {
        copyDir(skillsSrc, skillsOut)
        console.log('Copied src/main/skills to out/skills')
      }
    }
  }
}

export default defineConfig(({ command }) => {
  // 工具层 SCSS：变量 / mixin 自动注入到每个 scoped 与 module 片段
  const scssToolLayer = resolve(__dirname, 'src/renderer/src/styles/scss/_index.scss').replace(/\\/g, '/')

  return {
    main: {
      // 主进程包约 1.5 MB，构建时压缩；保留函数/类名便于日志与堆栈定位
      esbuild: { keepNames: command === 'build' },
      build: {
        minify: command === 'build' ? 'esbuild' : false,
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'src/main/index.ts')
          },
          external: [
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
            'docx',
            'exceljs',
            'pptxgenjs'
          ]
        }
      },
      plugins: [copySkillsPlugin()]
    },
    preload: {
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'src/preload/index.ts')
          },
          external: ['electron']
        }
      }
    },
    renderer: {
      root: resolve(__dirname, 'src/renderer'),
      plugins: [vue(), copySplashAssetsPlugin()],
      resolve: {
        alias: {
          '@': resolve(__dirname, 'src/renderer/src'),
          '@resources': resolve(__dirname, 'resources'),
          '@shared': resolve(__dirname, 'src/shared'),
          'node-sql-parser': resolve(__dirname, 'node_modules/node-sql-parser/build/mysql.js')
        }
      },
      css: {
        modules: {
          // 保留原始类名（默认 asIs），组件用 $style['is-open'] 访问，避免隐式改名
          generateScopedName: command === 'build' ? '[hash:base64:8]' : '[name]__[local]___[hash:base64:4]'
        },
        preprocessorOptions: {
          scss: {
            additionalData: `@use "${scssToolLayer}" as *;`
          }
        }
      },
      base: '/',
      build: {
        outDir: resolve(__dirname, 'out/renderer'),
        assetsInlineLimit: 0,
        rollupOptions: {
          output: {
            assetFileNames: 'assets/[name].[ext]',
            manualChunks: {
              codemirror: [
                '@codemirror/view',
                '@codemirror/state',
                '@codemirror/language',
                '@codemirror/commands',
                '@codemirror/lang-sql',
                '@codemirror/lang-markdown',
                '@codemirror/autocomplete',
                '@codemirror/theme-one-dark',
                'codemirror'
              ],
              sqlparser: ['node-sql-parser']
            }
          }
        }
      }
    }
  }
})
