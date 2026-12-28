/**
 * Relatos de mentira, SÓ no emulador, criados pelas mesmas funções que os moradores usam.
 *   npm run demo
 */
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import type { ConfirmarEntrada, RegistrarEntrada, RegistrarResposta } from '../shared/tipos';
import { PROJETO_DEMO } from './comum.mjs';

const cidadeId = 'sao-jose-do-rio-pardo';

async function morador(n: number) {
  const app = initializeApp({ projectId: PROJETO_DEMO, apiKey: 'emulador' }, `morador-${n}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9109', { disableWarnings: true });
  await signInAnonymously(auth);
  const f = getFunctions(app, 'southamerica-east1');
  connectFunctionsEmulator(f, '127.0.0.1', 5111);
  return {
    app,
    registrar: async (e: Omit<RegistrarEntrada, 'cidadeId'>) =>
      (await httpsCallable<RegistrarEntrada, RegistrarResposta>(f, 'registrarOcorrencia')({ cidadeId, ...e })).data,
    confirmar: (ocorrenciaId: string, voto: ConfirmarEntrada['voto']) =>
      httpsCallable<ConfirmarEntrada>(f, 'confirmarOcorrencia')({ cidadeId, ocorrenciaId, voto }),
  };
}

const relatos: { e: Omit<RegistrarEntrada, 'cidadeId'>; mais: number; resolver?: boolean }[] = [
  { e: { categoria: 'agua', bairroId: 'vila-formosa', descricao: 'Acabou por volta das 14h, a rua toda está sem.' }, mais: 13 },
  { e: { categoria: 'agua', bairroId: 'vila-pereira' }, mais: 5 },
  { e: { categoria: 'energia', bairroId: 'santo-antonio', descricao: 'Caiu depois de um estouro no poste.' }, mais: 8 },
  { e: { categoria: 'energia', bairroId: 'vila-formosa' }, mais: 2 },
  { e: { categoria: 'buracos', bairroId: 'centro', gravidade: 'grave', local: { lat: -21.5989, lng: -46.8902 }, descricao: 'Buraco fundo logo depois da lombada, já furou pneu.' }, mais: 6 },
  { e: { categoria: 'buracos', bairroId: 'centro', gravidade: 'moderada', local: { lat: -21.6031, lng: -46.8858 } }, mais: 1 },
  { e: { categoria: 'buracos', bairroId: 'vila-brasil', gravidade: 'leve', local: { lat: -21.6069, lng: -46.8991 } }, mais: 0 },
  { e: { categoria: 'terrenos', bairroId: 'natal-merli', situacoes: ['mato_alto', 'dengue'], local: { lat: -21.5817, lng: -46.9041 }, descricao: 'Tem pneu e garrafa juntando água.' }, mais: 4 },
  { e: { categoria: 'terrenos', bairroId: 'vila-brasil', situacoes: ['entulho', 'lixo'], local: { lat: -21.6093, lng: -46.8939 } }, mais: 2 },
  { e: { categoria: 'lixo', bairroId: 'jardim-santa-tereza', local: { lat: -21.6041, lng: -46.8839 }, descricao: 'Sacos e um sofá na calçada, já espalhando pela rua.' }, mais: 4 },
  { e: { categoria: 'agua', bairroId: 'residencial-dos-lagos' }, mais: 3, resolver: true },
  { e: { categoria: 'buracos', bairroId: 'vila-pereira', gravidade: 'moderada', local: { lat: -21.5951, lng: -46.8821 } }, mais: 2, resolver: true },
];

const gente = await Promise.all(Array.from({ length: 16 }, (_, i) => morador(i)));
for (const [i, r] of relatos.entries()) {
  const autor = gente[i % gente.length];
  const res = await autor.registrar({ ...r.e, ehOutroProblema: true });
  const outros = gente.filter((g) => g !== autor).slice(0, r.mais);
  await Promise.all(outros.map((g) => g.confirmar(res.ocorrenciaId, 'continua')));
  if (r.resolver) for (const g of outros.slice(0, 2)) await g.confirmar(res.ocorrenciaId, 'resolvido');
  console.log(`${res.resultado}: ${r.e.categoria} em ${r.e.bairroId}, +${r.mais}${r.resolver ? ', resolvido' : ''}`);
}
await Promise.all(gente.map((g) => deleteApp(g.app)));
process.exit(0);
