/**
 * Faz agora, SÓ neste computador, a pergunta "já voltou?" que no ar sai sozinha depois de horas ou dias.
 * Relate algo no site, rode, e a pergunta aparece na página inicial.
 *   npm run perguntar
 */
import { DEV, variaveis } from './comum.mjs';

Object.assign(process.env, variaveis('desenvolvimento', DEV));
// Só depois das variáveis: ao carregar, o servidor já se liga ao banco que elas indicam
const { banco, pool } = await import('../servidor/base/banco');
const { perguntarParadas } = await import('../servidor/tarefas/perguntas');

await banco.mudar("UPDATE ocorrencias SET perguntar_em = ? WHERE status IN ('aberta', 'em_andamento')", [Date.now()]);
const r = await perguntarParadas(Date.now() + 1);
console.log(`Pergunta feita em ${r.ocorrencias} relatos abertos. Notificações que sairiam: ${r.pessoas}.`);
await pool.end();
