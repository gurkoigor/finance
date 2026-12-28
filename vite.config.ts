import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Только в сборке: dev-сервер Vite использует инлайн-скрипты.
const csp = [
  "default-src 'self'",
  "connect-src 'self' https://api.frankfurter.dev https://cdn.jsdelivr.net https://api.dropboxapi.com https://content.dropboxapi.com",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

const cspPlugin: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' },
  ],
}

// В каждом значке Phosphor лежат шесть начертаний, а тонкие два приложению не нужны.
const slimIcons: Plugin = {
  name: 'slim-icons',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!/phosphor-icons\/react\/dist\/defs\//.test(id)) return
    return {
      code: code
        .replace(/\[\s*"light",[\s\S]*?\],\s*(?=\[\s*"regular")/, '')
        .replace(/,\s*\[\s*"thin",[\s\S]*?\]\s*(?=\]\))/, ''),
      map: null,
    }
  },
}

export default defineConfig({
  base: './',
  // Временные туннели для проверки с телефона вне домашней сети.
  preview: { allowedHosts: ['.trycloudflare.com'] },
  // Видна в «Настройках», чтобы на телефоне было понятно, какая версия открыта.
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
  plugins: [
    react(),
    cspPlugin,
    slimIcons,
    VitePWA({
      registerType: 'autoUpdate',
      // Регистрация из main.tsx: новая версия включается и перезагружает страницу сама.
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png'],
      // Без этого новая версия ждёт, пока закроют все вкладки.
      workbox: { skipWaiting: true, clientsClaim: true },
      manifest: {
        name: 'Мои финансы',
        short_name: 'Финансы',
        lang: 'ru',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
