import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const pasta = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const alias = { '@shared': pasta('./shared'), '@': pasta('./src') };

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,woff2}', 'icones/*.svg'], globIgnores: ['**/Admin*'] },
      devOptions: { enabled: false },
      manifest: {
        name: 'Cidade InFoco',
        short_name: 'Cidade InFoco',
        description: 'Sua cidade, seus relatos, problemas à vista.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#142348',
        categories: ['utilities', 'navigation'],
        icons: [
          { src: '/icones/icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icones/icone-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  resolve: { alias },
  server: {
    port: 5190,
    strictPort: true,
    host: '127.0.0.1',
    // No Windows, vigiar estas pastas impede os emuladores de salvar os dados ao sair
    watch: {
      ignored: ['**/.dados-emulador/**', '**/firebase-export-*/**', '**/.teste-hosting/**', '**/.ferramentas/**', '**/functions/**', '**/dist/**'],
    },
    // Card do WhatsApp e resposta da notificação vêm das funções, pelo emulador do Hosting
    proxy: { '/cartao': 'http://127.0.0.1:5055', '/responder': 'http://127.0.0.1:5055' },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // Bibliotecas mudam pouco: em arquivos próprios, continuam em cache quando o site é atualizado
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/]@?firebase/ },
            { name: 'mapa', test: /node_modules[\\/](leaflet|react-leaflet|@react-leaflet)/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'unidade', include: ['testes/unidade/**/*.test.ts'] } },
      {
        resolve: { alias },
        test: {
          name: 'integracao',
          include: ['testes/integracao/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 90_000,
        },
      },
    ],
  },
});
