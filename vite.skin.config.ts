/**
 * Second, fully separate build for the skin app ("Мой ебальник").
 *
 * It shares the code base, the Supabase project and the deploy with the budget app,
 * but is its own page with its own HTML, CSS, manifest, icons and service worker:
 *   budget → dist/            → https://<user>.github.io/<repo>/
 *   skin   → dist/moj-ebalnik → https://<user>.github.io/<repo>/moj-ebalnik/
 *
 * `npm run build` runs the budget build first (it empties dist/) and this one second.
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import path from 'node:path'
import { BRAND } from './src/skin/brand'

const repoRoot = __dirname
const ciBase = process.env.VITE_BASE // e.g. "/budgeting/" on GitHub Actions

export default defineConfig({
  root: path.resolve(repoRoot, BRAND.path),
  publicDir: 'public',
  envDir: repoRoot,
  base: ciBase ? `${ciBase}${BRAND.path}/` : './',
  build: {
    outDir: path.resolve(repoRoot, 'dist', BRAND.path),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  css: {
    postcss: {
      plugins: [tailwindcss({ config: path.resolve(repoRoot, 'tailwind.skin.config.js') }), autoprefixer()],
    },
  },
  server: { port: 5174 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: BRAND.name,
        short_name: BRAND.shortName,
        description: BRAND.tagline,
        lang: 'ru',
        theme_color: BRAND.themeLight,
        background_color: BRAND.themeLight,
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/supabase\.co/],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(repoRoot, 'src') },
  },
})
