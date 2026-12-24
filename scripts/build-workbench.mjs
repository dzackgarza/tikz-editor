#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const embedApp = path.join(root, 'apps', 'zettlr-embed')
const dist = path.join(embedApp, 'dist')

function run (command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: 'inherit' })
}

const tsc = [ '--package', 'typescript@5.9.3', 'tsc' ]
run('bunx', [ 'lezer-generator', '--typeScript', 'src/grammar/tikz.grammar', '-o', 'src/grammar/tikz-parser.ts' ], path.join(root, 'packages/lezer-tikz'))
for (const name of [ 'lezer-tikz', 'lang-tikz', 'core' ]) {
  run('bunx', [ ...tsc, '-p', path.join(root, `packages/${name}/tsconfig.json`) ], root)
}
run('bunx', [ ...tsc, '--noEmit', '-p', path.join(embedApp, 'tsconfig.json') ], root)
run('bun', [ 'run', 'build' ], embedApp)

const coreRequire = createRequire(path.join(root, 'packages/core/package.json'))
const appRequire = createRequire(path.join(root, 'packages/app/package.json'))
const mathjax = path.dirname(coreRequire.resolve('mathjax/package.json'))
const newcm = path.dirname(appRequire.resolve('@mathjax/mathjax-newcm-font/package.json'))
const mathjaxVersion = JSON.parse(await readFile(path.join(mathjax, 'package.json'), 'utf8')).version
const newcmVersion = JSON.parse(await readFile(path.join(newcm, 'package.json'), 'utf8')).version
if (mathjaxVersion !== '4.1.1' || newcmVersion !== '4.1.1') {
  throw new Error(`Unexpected MathJax runtime versions: mathjax=${mathjaxVersion}, mathjax-newcm-font=${newcmVersion}`)
}
await cp(mathjax, path.join(dist, 'mathjax'), { recursive: true })
const fontTarget = path.join(dist, 'mathjax', 'output', 'fonts', 'mathjax-newcm-font')
await cp(path.join(newcm, 'svg.js'), path.join(fontTarget, 'svg.js'))
await cp(path.join(newcm, 'svg'), path.join(fontTarget, 'svg'), { recursive: true })
await cp(path.join(mathjax, 'LICENSE'), path.join(dist, 'MATHJAX-LICENSE.txt'))
console.log(`Built the workbench bundle in ${dist}`)
