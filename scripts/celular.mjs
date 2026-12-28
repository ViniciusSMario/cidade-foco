import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEV, RAIZ, esperarServidor, node, variaveis } from './comum.mjs';

/**
 * Abre o site no celular por um túnel com https, montado e servido como na hospedagem. Até a notificação chega de verdade.
 * Usa os dados do `npm run dev`, que precisa estar ligado em outra janela.
 *
 * O túnel é o Pinggy grátis, pelo ssh que já vem no Windows: nada para instalar. Dura 60 minutos e volta com outro link.
 */
const PORTA = 5195;
await esperarServidor(DEV.servidor, 3).catch(() => {
  console.error('\nLigue primeiro o ambiente de teste, em outra janela: npm run dev\n');
  process.exit(1);
});

const pasta = mkdtempSync(join(tmpdir(), 'cidade-infoco-celular-'));
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }));
console.log('Preparando o site para o celular...');
const { status } = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', pasta, '--emptyOutDir', '--logLevel', 'warn'], { cwd: RAIZ, stdio: 'inherit' });
if (status) process.exit(1);

let tunel;
let servidor;
let ultimo = '';
async function abrir(link) {
  servidor?.kill();
  // Endereço público: valem as regras de produção, e a chave de instalação fica desligada
  servidor = node(['pronto/servidor.cjs'], variaveis('producao', { ...DEV, servidor: PORTA }, { URL_PUBLICA: link, PASTA_SITE: pasta, CHAVE_INSTALACAO: '' }));
  await esperarServidor(PORTA);
  console.log(`\nAbra no celular:\n\n  ${link}\n\nPainel: ${link}/admin\nNa primeira vez aparece um aviso do Pinggy: toque no botão para entrar no site.\nQuem tiver o link vê e usa o site de teste. Ele muda a cada 60 minutos. Ctrl+C desliga.\n`);
}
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
    abrir(link).catch((e) => (console.error(e.message), sair(1)));
  };
  tunel.stdout.on('data', ler);
  tunel.stderr.on('data', ler);
  tunel.on('error', () => (console.error('\nNão achei o programa ssh nesta máquina.\n'), sair(1)));
  tunel.on('exit', () => {
    ultimo = '';
    console.log('O túnel fechou. Abrindo outro, com um link novo...');
    setTimeout(abrirTunel, 3000);
  });
}
function sair(codigo) {
  tunel?.removeAllListeners('exit');
  tunel?.kill();
  servidor?.kill();
  process.exit(codigo);
}
process.on('SIGINT', () => sair(0));
process.on('SIGTERM', () => sair(0));
abrirTunel();
