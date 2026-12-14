import fs from 'node:fs'
import path from 'node:path'
import { builtinModules } from 'node:module'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import {
  ELECTRON_PROVIDED_PACKAGES,
  MAIN_RUNTIME_EXTERNALS,
  PRELOAD_RUNTIME_EXTERNALS
} from '../scripts/runtimeDependencyPolicy'

const root = path.resolve(__dirname, '..')
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const nodeBuiltins = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)])
const electronProvided = new Set(ELECTRON_PROVIDED_PACKAGES)

function packageName(specifier: string) {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

function isBarePackage(specifier: string) {
  return (
    Boolean(specifier) &&
    !specifier.startsWith('.') &&
    !specifier.startsWith('/') &&
    !specifier.startsWith('#') &&
    !specifier.startsWith('node:')
  )
}

function listTypeScriptFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) return listTypeScriptFiles(fullPath)
    if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('.spec.ts')) return []
    return [fullPath]
  })
}

function collectRuntimeImports(filePath: string): string[] {
  const sourceText = fs.readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true)
  const imports = new Set<string>()

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.importClause?.isTypeOnly) imports.add(node.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.isTypeOnly) imports.add(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const [argument] = node.arguments
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(argument)) {
        imports.add(argument.text)
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require' &&
        ts.isStringLiteral(argument)
      ) {
        imports.add(argument.text)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return [...imports]
}

describe('runtime dependency boundaries', () => {
  it('keeps main/preload external packages in production dependencies', () => {
    const externals = [...MAIN_RUNTIME_EXTERNALS, ...PRELOAD_RUNTIME_EXTERNALS]
    const duplicates = [MAIN_RUNTIME_EXTERNALS, PRELOAD_RUNTIME_EXTERNALS].flatMap((list) =>
      list.filter((name, index) => list.indexOf(name) !== index)
    )

    expect(duplicates).toEqual([])

    const missingProductionPackages = [...new Set(externals)]
      .filter((specifier) => isBarePackage(specifier))
      .map(packageName)
      .filter((name) => !nodeBuiltins.has(name) && !electronProvided.has(name))
      .filter((name) => !Object.hasOwn(packageJson.dependencies || {}, name))

    expect(missingProductionPackages).toEqual([])
  })

  it('documents Electron as runtime-provided rather than a production npm package', () => {
    for (const name of ELECTRON_PROVIDED_PACKAGES) {
      expect(Object.hasOwn(packageJson.devDependencies || {}, name), `${name} must be available to build/test`).toBe(
        true
      )
      expect(Object.hasOwn(packageJson.dependencies || {}, name), `${name} is supplied by the packaged runtime`).toBe(
        false
      )
    }
  })

  it('keeps bare imports in copied built-in skill handlers available at runtime', () => {
    const skillsRoot = path.join(root, 'src/main/skills/builtin')
    const missingPackages = listTypeScriptFiles(skillsRoot).flatMap((filePath) =>
      collectRuntimeImports(filePath)
        .filter(isBarePackage)
        .map(packageName)
        .filter((name) => !nodeBuiltins.has(name) && !electronProvided.has(name))
        .filter((name) => !Object.hasOwn(packageJson.dependencies || {}, name))
        .map((name) => `${path.relative(root, filePath)} -> ${name}`)
    )

    expect(missingPackages).toEqual([])
  })
})
