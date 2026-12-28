import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, sep } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { RAIZ } from './comum.mjs';

/**
 * Abre o ambiente de teste no celular, por um túnel com https. Precisa do `npm run dev` ligado em outra janela.
 *
 * O túnel é o Pinggy grátis, pelo ssh que já vem no Windows: nada para instalar. Ele dura 60 minutos e volta com outro
 * link. O link é público, e o emulador aceita qualquer um como administrador, então tudo aqui exige a chave do link.
 */
const PORTA = 5195;
// Curta, para dar para digitar. São 32^10 combinações, e ela muda a cada vez que o comando roda
const CHAVE = [...randomBytes(10)].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const EMULADORES = { contas: 9109, funcoes: 5111, banco: 8188, fotos: 9119, hosting: 5055 };
const ROTAS = [
  ['/identitytoolkit.googleapis.com/', EMULADORES.contas],
  ['/securetoken.googleapis.com/', EMULADORES.contas],
  ['/google.firestore.v1.Firestore/', EMULADORES.banco],
  ['/v1/projects/', EMULADORES.banco],
  ['/funcoes/', EMULADORES.funcoes, (url) => url.slice('/funcoes'.length)],
  ['/v0/b/', EMULADORES.fotos],
  ['/cartao/', EMULADORES.hosting],
  ['/responder', EMULADORES.hosting],
];
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

const ligada = (porta) =>
  new Promise((ok) => {
    const s = connect({ port: porta, host: '127.0.0.1' });
    s.once('connect', () => (s.destroy(), ok(true)));
    s.once('error', () => ok(false));
  });
for (const porta of Object.values(EMULADORES))
  if (!(await ligada(porta))) {
    console.error('\nLigue primeiro o ambiente de teste, em outra janela: npm run dev\n');
    process.exit(1);
  }

const pasta = mkdtempSync(join(tmpdir(), 'cidade-infoco-celular-'));
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }));
console.log('Preparando o site para o celular...');
const { status } = spawnSync(
  process.execPath,
  [join(RAIZ, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'development', '--outDir', pasta, '--emptyOutDir', '--logLevel', 'warn'],
  { cwd: RAIZ, env: { ...process.env, VITE_NO_CELULAR: 'true' }, stdio: 'inherit' },
);
if (status) process.exit(1);

const confere = (valor) => typeof valor === 'string' && valor.length === CHAVE.length && timingSafeEqual(Buffer.from(valor), Buffer.from(CHAVE));
const cookie = (req) => /(?:^|;\s*)chave=([a-z2-9]{10})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];

function repassar(req, res, porta, caminho) {
  // "owner" é a senha-mestra dos emuladores: passa por cima de todas as regras
  if (/^bearer\s+owner$/i.test(req.headers.authorization ?? '')) return res.writeHead(403).end();
  const headers = { ...req.headers, host: `127.0.0.1:${porta}` };
  // Sem o endereço do túnel, cada aparelho conta como uma pessoa, como em http://localhost:5190
  for (const h of ['cookie', 'x-forwarded-for', 'x-real-ip', 'forwarded']) delete headers[h];
  const ida = request({ host: '127.0.0.1', port: porta, path: caminho, method: req.method, headers }, (volta) => {
    res.writeHead(volta.statusCode, volta.headers);
    volta.pipe(res);
  });
  ida.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
  res.on('close', () => ida.destroy());
  req.pipe(ida);
}

// Compactado, e com o que tem código no nome guardado no aparelho, para não pesar no túnel nem no 4G
const prontos = new Map();
function arquivo(res, caminho) {
  let nome = join(pasta, caminho);
  const achou = nome.startsWith(pasta + sep) && statSync(nome, { throwIfNoEntry: false })?.isFile();
  if (!achou && extname(caminho)) return res.writeHead(404).end();
  if (!achou) nome = join(pasta, 'index.html');
  const compacta = !/\.(png|woff2)$/.test(nome);
  const versao = nome + statSync(nome).mtimeMs;
  if (!prontos.has(versao)) prontos.set(versao, compacta ? brotliCompressSync(readFileSync(nome)) : readFileSync(nome));
  res
    .writeHead(200, {
      'content-type': TIPOS[extname(nome)] ?? 'application/octet-stream',
      'cache-control': caminho.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(compacta && { 'content-encoding': 'br' }),
    })
    .end(prontos.get(versao));
}

const servidor = createServer((req, res) => {
  let url, caminho;
  try {
    url = new URL(req.url, 'http://local');
    caminho = decodeURIComponent(url.pathname);
  } catch {
    return res.writeHead(400).end();
  }
  if (confere(url.searchParams.get('chave'))) {
    url.searchParams.delete('chave');
    return res
      .writeHead(302, { location: url.pathname + url.search, 'set-cookie': `chave=${CHAVE}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400` })
      .end();
  }
  // O navegador busca estes sem o cookie, ao instalar o aplicativo. São públicos de qualquer jeito
  const aberto = url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/icones/');
  if (!aberto && !confere(cookie(req)))
    return res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Abra pelo link completo, com a chave no fim.');
  const rota = ROTAS.find(([inicio]) => req.url.startsWith(inicio));
  if (rota) return repassar(req, res, rota[1], rota[2]?.(req.url) ?? req.url);
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  arquivo(res, caminho);
});
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? '\nO acesso pelo celular já está ligado em outra janela.\n' : e);
  process.exit(1);
});
await new Promise((ok) => servidor.listen(PORTA, '127.0.0.1', ok));

let tunel;
let ultimo = '';
function abrirTunel() {
  tunel = spawn(
    'ssh',
    [
      '-T', '-p', '443', '-R', `0:127.0.0.1:${PORTA}`,
      '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=15',
      '-o', 'StrictHostKeyChecking=accept-new',
      // Entrada anônima: não oferece as chaves ssh desta máquina ao serviço
      '-o', 'BatchMode=yes', '-o', 'PubkeyAuthentication=no', '-F', 'none',
      'teste@free.pinggy.io', // sem um nome aqui, o ssh enviaria o do usuário do Windows
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
  const ler = (dados) => {
    const link = /https:\/\/(?!dashboard)[a-z0-9.-]+\.pinggy(?:-free)?\.(?:net|link|io)/.exec(String(dados))?.[0];
    if (!link || link === ultimo) return;
    ultimo = link;
    console.log(`\nAbra no celular:\n\n  ${link}/?chave=${CHAVE}\n\nPainel: ${link}/admin?chave=${CHAVE}\nNa primeira vez aparece um aviso do Pinggy: toque no botão para entrar no site.\nQuem tiver o link entra. Ele muda a cada 60 minutos. Ctrl+C desliga.\n`);
  };
  tunel.stdout.on('data', ler);
  tunel.stderr.on('data', ler);
  tunel.on('error', () => (console.error('\nNão achei o programa ssh nesta máquina.\n'), process.exit(1)));
  tunel.on('exit', () => {
    ultimo = '';
    console.log('O túnel fechou. Abrindo outro, com um link novo...');
    setTimeout(abrirTunel, 3000);
  });
}
abrirTunel();
const sair = () => {
  tunel?.removeAllListeners('exit');
  tunel?.kill();
  process.exit(0);
};
process.on('SIGINT', sair);
process.on('SIGTERM', sair);
