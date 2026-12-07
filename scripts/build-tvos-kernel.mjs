#!/usr/bin/env node
/**
 * Impacchetta il kernel condiviso (src/platform/tvos/kernel.ts) in un unico
 * script IIFE per JavaScriptCore: apps/tvos/MyHomeTV/Generated/myhome-kernel.js.
 *
 * Usa Vite (già dipendenza diretta del progetto) in library mode, senza la
 * config dell'app. È eseguito dalla build Xcode (fase "Kernel S.I.M.I.") e da
 * apps/tvos/scripts/build-ipa.sh: il bundle non si committa, si rigenera.
 */
import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = process.argv[2] ? resolve(process.argv[2]) : resolve(root, 'apps/tvos/MyHomeTV/Generated')

await build({
  configFile: false,
  logLevel: 'warn',
  root,
  // Niente public/: nel bundle dell'app tvOS va solo il kernel.
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    target: 'es2020',
    reportCompressedSize: false,
    lib: {
      entry: resolve(root, 'src/platform/tvos/kernel-entry.ts'),
      formats: ['iife'],
      name: 'MyHomeKernelBundle',
      fileName: () => 'myhome-kernel.js',
    },
  },
})
console.log(`kernel tvOS → ${resolve(outDir, 'myhome-kernel.js')}`)
