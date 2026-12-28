import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously, signInWithCustomToken } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { getApps, initializeApp as iniciarAdmin } from 'firebase-admin/app';
import { getAuth as authAdmin } from 'firebase-admin/auth';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getStorage as storageAdmin } from 'firebase-admin/storage';
import type { FotoResposta, Ocorrencia, RegistrarEntrada, RegistrarResposta } from '../../shared/tipos';

export const PROJETO = 'demo-cidade-alerta-teste';
export const BALDE = `${PROJETO}.appspot.com`;
export const HOSTING = 'http://127.0.0.1:5155';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8288';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9209';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9219';

if (!getApps().length) iniciarAdmin({ projectId: PROJETO, storageBucket: BALDE });
export const db = getFirestore();
export const balde = storageAdmin().bucket();

export const CENTRO = { lat: -21.6, lng: -46.89 };

/** Cada arquivo de teste usa a própria cidade, para rodarem ao mesmo tempo. */
export async function criarCidade(id: string, extras: object = {}, bairros = 14) {
  await db.doc(`cidades/${id}`).set({
    nome: 'São José do Rio Pardo',
    uf: 'SP',
    codigoIbge: '3549706',
    centro: CENTRO,
    zoom: 14,
    limites: { sul: -21.7, oeste: -47.03, norte: -21.48, leste: -46.75 },
    categorias: ['agua', 'energia', 'buracos', 'terrenos', 'lixo'],
    ativa: true,
    fotosExigemAprovacao: true,
    relatosParaAvisar: 1,
    ...extras,
  });
  await Promise.all(
    Array.from({ length: bairros }, (_, i) =>
      db.doc(`cidades/${id}/bairros/b${i}`).set({
        nome: `Bairro ${i}`,
        centro: { lat: CENTRO.lat + i * 0.002, lng: CENTRO.lng },
        tipo: 'urbano',
        ativo: true,
      }),
    ),
  );
}

/** A primeira chamada a cada função demora segundos no emulador. Acorda todas antes de medir qualquer coisa. */
export const aquecer = (...funcoes: string[]) =>
  Promise.all(
    funcoes.map((f) =>
      fetch(`http://127.0.0.1:5211/${PROJETO}/southamerica-east1/${f}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"data":{}}',
      }).then((r) => r.text()),
    ),
  );

let n = 0;
const apps: FirebaseApp[] = [];
export async function pessoa(cidadeId: string, admin?: { papel: 'geral' | 'cidade'; cidades: string[] }) {
  const app = initializeApp({ projectId: PROJETO, apiKey: 'teste', storageBucket: BALDE }, `p${process.pid}-${n++}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9209', { disableWarnings: true });
  let uid: string;
  if (admin) {
    const u = await authAdmin().createUser({ email: `a${process.pid}-${n}@exemplo.test` });
    await db.doc(`administradores/${u.uid}`).set({ nome: 'Teste', email: u.email, ...admin, criadoEm: Timestamp.now() });
    uid = (await signInWithCustomToken(auth, await authAdmin().createCustomToken(u.uid))).user.uid;
  } else uid = (await signInAnonymously(auth)).user.uid;
  const f = getFunctions(app, 'southamerica-east1');
  connectFunctionsEmulator(f, '127.0.0.1', 5211);
  const chamar = async <R>(nome: string, dados: object) => (await httpsCallable(f, nome)({ cidadeId, ...dados })).data as R;
  /** A mesma chamada, com o cabeçalho de rede que se quiser. No emulador, sem ele cada pessoa é uma rede. */
  const chamarDe = async <R>(cabecalho: string, nome: string, dados: object): Promise<R> => {
    const r = await fetch(`http://127.0.0.1:5211/${PROJETO}/southamerica-east1/${nome}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': cabecalho,
        authorization: `Bearer ${await auth.currentUser!.getIdToken()}`,
      },
      body: JSON.stringify({ data: { cidadeId, ...dados } }),
    });
    const corpo = (await r.json()) as { result?: R; error?: { status: string } };
    if (corpo.error) throw new Error(corpo.error.status);
    return corpo.result!;
  };
  return {
    uid,
    chamar,
    chamarDe,
    // Mesmo formato que a tela envia: campos sem valor vão como undefined, que o SDK transforma em null
    registrar: (e: Omit<RegistrarEntrada, 'cidadeId'>) =>
      chamar<RegistrarResposta>('registrarOcorrencia', {
        descricao: '',
        gravidade: undefined,
        situacoes: [],
        local: undefined,
        ehOutroProblema: false,
        ...e,
      }),
    votar: (ocorrenciaId: string, voto: string) => chamar<{ status: string; faltam: number }>('confirmarOcorrencia', { ocorrenciaId, voto }),
    denunciar: (ocorrenciaId: string) => chamar('denunciarOcorrencia', { ocorrenciaId, motivo: 'não existe' }),
    moderar: (ocorrenciaId: string, acao: object) => chamar('moderarOcorrencia', { ocorrenciaId, acao }),
    enviarFoto: (ocorrenciaId: string, bytes: Buffer) =>
      chamar<FotoResposta>('enviarFoto', { ocorrenciaId, jpeg: bytes.toString('base64') }),
  };
}
export const fecharTudo = () => Promise.all(apps.map((a) => deleteApp(a)));

export const ler = async (cidadeId: string, id: string) =>
  (await db.doc(`cidades/${cidadeId}/ocorrencias/${id}`).get()).data() as Ocorrencia | undefined;

/** Gatilhos rodam depois da resposta: espera a condição, sem dormir um tempo fixo. */
export async function ate<T>(ler: () => Promise<T>, ok: (v: T) => boolean, ms = 40_000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await ler();
    if (ok(v) || Date.now() > fim) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
}
