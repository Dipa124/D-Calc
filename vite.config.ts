import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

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

/** Fetches the core and the two fonts alongside the script, not after it. */
const preload: Plugin = {
  name: 'preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle }) => Object.keys(bundle ?? {})
      .filter((f) => /\.wasm$|\/(archivo|bodoni-moda)-latin-wght-normal[^/]*\.woff2$/.test(f))
      .map((f) => ({
        tag: 'link',
        injectTo: 'head' as const,
        attrs: { rel: 'preload', href: `./${f}`, crossorigin: '', ...(f.endsWith('.wasm') ? { as: 'fetch' } : { as: 'font', type: 'font/woff2' }) },
      })),
  },
}

export default defineConfig({
  // Relative paths: the same build works on GitHub Pages, Vercel or any folder.
  base: './',
  plugins: [react(), csp, preload],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0])
