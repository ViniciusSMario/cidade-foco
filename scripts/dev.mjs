import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { RAIZ, ambiente } from './comum.mjs';

/** Um comando só para desenvolver: funções recompilando, emuladores, dados iniciais e site. */
const PORTAS = { site: 5190, central: 4440, banco: 8188 };
const env = ambiente();
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ocupada = (porta) =>
  new Promise((ok) => {
    const s = connect({ port: porta, host: '127.0.0.1' });
    s.once('connect', () => (s.destroy(), ok(true)));
    s.once('error', () => ok(false));
  });
const parar = (mensagem) => {
  console.error(`\n${mensagem}\n`);
  process.exit(1);
};

/**
 * Fechar a janela no X (em vez de Ctrl+C) pode deixar o banco do emulador vivo, segurando a porta.
 * Só encerra o processo se ele usar o Java da pasta .ferramentas deste projeto.
 */
function encerrarSobra(porta) {
  if (process.platform !== 'win32') return false;
  const nosso = join(RAIZ, '.ferramentas').replaceAll("'", "''");
  const { stdout } = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$p = Get-NetTCPConnection -State Listen -LocalPort ${porta} -ErrorAction SilentlyContinue | Select-Object -First 1 | ForEach-Object { Get-Process -Id $_.OwningProcess }; if ($p -and $p.Path -and $p.Path.StartsWith('${nosso}\\', 'OrdinalIgnoreCase')) { Stop-Process -Id $p.Id -Force; 'encerrado' }`,
    ],
    { encoding: 'utf8' },
  );
  return stdout.includes('encerrado');
}

if (await ocupada(PORTAS.central)) parar('O Cidade InFoco já está ligado em outra janela: http://localhost:5190');
if (await ocupada(PORTAS.site)) parar(`A porta ${PORTAS.site} está em uso por outro programa. Feche-o e tente de novo.`);
if (await ocupada(PORTAS.banco)) {
  if (!encerrarSobra(PORTAS.banco)) parar(`A porta ${PORTAS.banco} está em uso por outro programa. Feche-o e tente de novo.`);
  console.log('O banco de teste tinha ficado aberto da última vez. Foi reiniciado.');
  for (let i = 0; i < 20 && (await ocupada(PORTAS.banco)); i++) await esperar(250);
}

let saindo = false;
const filhos = [];
const rodar = (args, cwd = RAIZ) => {
  const p = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
  filhos.push(p);
  return p;
};
const encerrar = (codigo) => {
  filhos.forEach((p) => p.exitCode === null && p.kill());
  process.exit(codigo);
};
process.on('SIGINT', () => {
  if (saindo) return;
  saindo = true;
  console.log('\nSalvando os dados e desligando. Espere alguns segundos.');
  setTimeout(() => encerrar(1), 40_000).unref();
});

// O emulador do Hosting exige que dist/ exista
if (!existsSync(join(RAIZ, 'dist'))) {
  mkdirSync(join(RAIZ, 'dist'));
  writeFileSync(join(RAIZ, 'dist/index.html'), '<!doctype html><title>Cidade InFoco</title>Rode npm run build:web');
}
await new Promise((ok) => rodar(['build.mjs'], join(RAIZ, 'functions')).on('exit', ok));
rodar(['build.mjs', '--watch'], join(RAIZ, 'functions'));
// Os emuladores mandam: quando terminam (Ctrl+C, já com os dados salvos, ou por erro), o resto termina junto
rodar(['scripts/emuladores.mjs']).on('exit', (codigo) => {
  if (!saindo) console.error('\nOs emuladores pararam. Veja a mensagem acima. É preciso Java 21 ou mais novo.\n');
  encerrar(saindo ? 0 : codigo || 1);
});

for (let i = 0; !(await ocupada(PORTAS.banco)); i++) {
  if (i > 180) {
    console.error('\nOs emuladores não subiram em 3 minutos.\n');
    encerrar(1);
  }
  await esperar(1000);
}
if (!saindo) {
  rodar(['node_modules/tsx/dist/cli.mjs', 'scripts/semear.ts', '--emulador']);
  rodar(['node_modules/vite/bin/vite.js']);
}
