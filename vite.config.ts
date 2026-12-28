import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build } from 'esbuild';
import { defineConfig, type Plugin } from 'vite';

const pasta = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const alias = { '@shared': pasta('./shared'), '@': pasta('./src') };

/**
 * Monta o service worker (src/sw.ts) com a lista do que o aparelho guarda para abrir sem internet. O painel fica de fora:
 * morador não precisa dele. Arquivo de assets/ já tem o código no nome; os outros levam o resumo do conteúdo.
 */
function semInternet(): Plugin {
  let destino = '';
  return {
    name: 'sem-internet',
    apply: 'build',
    configResolved: (c) => void (destino = c.build.outDir),
    async writeBundle() {
      const guardar = readdirSync(destino, { recursive: true, encoding: 'utf8' })
        .map((nome) => nome.replaceAll('\\', '/'))
        .filter((nome) => /^(index\.html|manifest\.webmanifest|assets\/(?!Admin).+\.(js|css|woff2)|icones\/(.+\.svg|icone-(?!180).+\.png))$/.test(nome))
        .sort()
        .map((url) => ({ url, revision: url.startsWith('assets/') ? null : createHash('md5').update(readFileSync(join(destino, url))).digest('hex') }));
      await build({
        entryPoints: [pasta('./src/sw.ts')],
        outfile: join(destino, 'sw.js'),
        bundle: true,
        minify: true,
        target: 'es2022',
        alias: { '@shared': alias['@shared'] },
        define: { 'self.__WB_MANIFEST': JSON.stringify(guardar), 'process.env.NODE_ENV': '"production"' },
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    semInternet(),
  ],
  resolve: { alias },
  server: {
    port: 5190,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/.dados/**', '**/.dados-emulador/**', '**/pronto/**', 'servidor/**', '**/dist/**'] },
    proxy: Object.fromEntries(['/api', '/fotos', '/cartao'].map((c) => [c, 'http://127.0.0.1:5111'])),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // Bibliotecas mudam pouco: em arquivos próprios, continuam em cache quando o site é atualizado
        codeSplitting: {
          groups: [
            { name: 'mapa', test: /node_modules[\\/](leaflet|react-leaflet|@react-leaflet)/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
});
