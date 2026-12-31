import react from '@vitejs/plugin-react'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import type { Locale } from './src/lib/types'
import { guideOf, headOf, LANGS, pathOf, shellOf, sitemap } from './src/seo/pages'

/** Only the built page gets the policy: the dev server needs inline scripts. */
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'none'",
          "script-src 'self' 'wasm-unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self'",
          "connect-src 'self'",
          "worker-src 'self'",
          "manifest-src 'self'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; '),
      },
    },
  ],
}

/** Fetches the core and the font alongside the script, not after it. */
const preload: Plugin = {
  name: 'preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle }) => Object.keys(bundle ?? {})
      .filter((f) => /\.wasm$|\/mona-sans-latin-wdth-normal[^/]*\.woff2$/.test(f))
      .map((f) => ({
        tag: 'link',
        injectTo: 'head' as const,
        attrs: { rel: 'preload', href: `./${f}`, crossorigin: '', ...(f.endsWith('.wasm') ? { as: 'fetch' } : { as: 'font', type: 'font/woff2' }) },
      })),
  },
}

/** One real page per language: same app, its own address, head and text. */
const fill = (html: string, l: Locale) =>
  html.replace('<!--head-->', () => headOf(l)).replace('<!--shell-->', () => shellOf(l)).replace('<!--guide-->', () => guideOf(l))
const pages: Plugin = {
  name: 'pages',
  transformIndexHtml: { order: 'pre', handler: (html, { server }) => (server ? fill(html, 'es') : html) },
  writeBundle({ dir }) {
    const html = readFileSync(join(dir!, 'index.html'), 'utf8')
    for (const l of LANGS) {
      const page = l === 'es' ? html : html.replace('<html lang="es"', `<html lang="${l}"`).replace(/(href|src)="\.\//g, '$1="../')
      mkdirSync(join(dir!, pathOf(l)), { recursive: true })
      writeFileSync(join(dir!, pathOf(l), 'index.html'), fill(page, l))
    }
    writeFileSync(join(dir!, 'sitemap.xml'), sitemap(new Date().toISOString().slice(0, 10)))
  },
}

export default defineConfig({
  // Relative paths: the same build works on GitHub Pages, Vercel or any folder.
  base: './',
  plugins: [react(), csp, preload, pages],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0])
