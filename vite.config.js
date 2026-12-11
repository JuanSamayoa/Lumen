import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Lumen',
        short_name: 'Lumen',
        description:
          'Reproductor web minimalista para listas M3U, streams HLS y videos locales.',
        theme_color: '#08080b',
        background_color: '#08080b',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'es',
        dir: 'ltr',
        categories: ['entertainment', 'video'],
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // movi-player/element.slim pesa ~3.6 MB: necesita un límite mayor.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // El WASM de movi (5.6 MB) se cachea tras el primer uso, no en la
            // instalación, para no inflar el precache inicial.
            urlPattern: /\/assets\/movi-.*\.wasm$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lumen-wasm',
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ],
  build: {
    // Video.js is heavy and lazily imported: keep it in its own chunk so the
    // initial bundle stays small.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/video.js')) return 'videojs';
          return undefined;
        }
      }
    }
  }
});
