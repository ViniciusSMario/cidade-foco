/**
 * Faz agora, SÓ no emulador, a pergunta "já voltou?" que no ar sai sozinha depois de horas ou dias.
 * Relate algo no site, rode, e a pergunta aparece na página inicial.
 *   npm run perguntar
 */
import { PROJETO_DEMO } from './comum.mjs';

process.env.GCLOUD_PROJECT = PROJETO_DEMO;
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8188';
process.env.FUNCTIONS_EMULATOR = 'true';
// Só depois das variáveis: ao carregar, as funções já se conectam ao banco que elas indicam
const { db } = await import('../functions/src/base/firebase');
const { perguntarParadas } = await import('../functions/src/agendadas/perguntas');

const abertas = await db.collectionGroup('ocorrencias').where('status', 'in', ['aberta', 'em_andamento']).get();
await Promise.all(abertas.docs.map((d) => d.ref.update({ perguntarEm: new Date() })));
const r = await perguntarParadas(Date.now() + 1);
console.log(`Pergunta feita em ${r.ocorrencias} relatos abertos. Notificações que sairiam: ${r.pessoas}.`);
process.exit(0);
