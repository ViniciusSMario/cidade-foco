import { connect } from 'node:net';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { ligarBanco } from './banco.mjs';
import { DADOS, DEV, RAIZ, criarBanco, esperarServidor, node, variaveis } from './comum.mjs';
import { vigiar } from './montar.mjs';

/** Um comando só para desenvolver: banco de dados, servidor (que religa a cada mudança) e site. */
const ADMIN = 'admin@cidade-alerta.test';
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
if (await ocupada(DEV.site)) parar('A porta 5190 está em uso. O Cidade InFoco já deve estar ligado em outra janela: http://localhost:5190');
if (await ocupada(DEV.servidor)) parar(`A porta ${DEV.servidor} está em uso por outro programa. Feche-o e tente de novo.`);
try {
  process.loadEnvFile(join(RAIZ, '.env.local'));
} catch {
  // Sem o arquivo, o acesso ao painel é criado em /admin/primeiro-acesso
}
const env = variaveis('desenvolvimento', DEV, { URL_PUBLICA: `http://localhost:${DEV.site}`, CHAVE_INSTALACAO: 'chave-so-deste-computador' });

let saindo = false;
let servidor;
let site;
const banco = await ligarBanco({ pasta: join(DADOS, 'mysql'), porta: DEV.banco }).catch((e) => parar(e.message));
async function encerrar(codigo) {
  if (saindo) return;
  saindo = true;
  console.log('\nDesligando. Espere alguns segundos.');
  servidor?.kill();
  site?.kill();
  await banco.desligar();
  process.exit(codigo);
}
process.on('SIGINT', () => void encerrar(0));
process.on('SIGTERM', () => void encerrar(0));

await criarBanco(DEV.banco, env.BANCO_NOME);
await vigiar(() => {
  if (saindo) return;
  servidor?.kill();
  servidor = node(['pronto/servidor.cjs'], env);
});
await esperarServidor(DEV.servidor);

const c = await mysql.createConnection({ host: '127.0.0.1', port: DEV.banco, user: 'root', database: env.BANCO_NOME });
const [[{ n }]] = await c.query('SELECT COUNT(*) n FROM administradores');
await c.end();
if (!n && env.SENHA_TESTE) {
  const r = await fetch(`http://127.0.0.1:${DEV.servidor}/api/primeiroAcesso`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chave: env.CHAVE_INSTALACAO, nome: 'Administração', email: ADMIN, senha: env.SENHA_TESTE }),
  });
  console.log(r.ok ? `Acesso de teste ao painel criado: ${ADMIN}, com a senha do .env.local` : `Acesso de teste não criado: ${await r.text()}`);
} else if (!n) console.log(`Crie o acesso ao painel em http://localhost:${DEV.site}/admin/primeiro-acesso com a chave ${env.CHAVE_INSTALACAO}`);

if (!saindo) {
  site = node(['node_modules/vite/bin/vite.js'], env);
  site.on('exit', (codigo) => void encerrar(codigo ?? 1));
}
