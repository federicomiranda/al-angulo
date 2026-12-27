import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  server: { port: 5188 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // src/pwa.ts registers it: it decides when a new version may reload the page.
      injectRegister: false,
      // Our own worker, src/sw.js: network first for the page, one cache per build for the rest.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: { globPatterns: ['**/*.{js,css,html,woff2,png}'] },
      // The pattern above already takes them.
      includeManifestIcons: false,
      manifest: {
        id: './',
        name: 'Al Ángulo',
        short_name: 'Al Ángulo',
        description: 'Penales, tiros libres y jugadas clave en 3D. Apuntá, elegí dónde pegarle y clavala al ángulo.',
        lang: 'es-AR',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'any',
        background_color: '#a4c6d6',
        theme_color: '#79acca',
        categories: ['games', 'sports'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
