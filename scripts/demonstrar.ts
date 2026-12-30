/**
 * Relatos de mentira, SÓ neste computador, criados pelo mesmo caminho que os moradores usam.
 *   npm run demo
 */
import type { ConfirmarEntrada, RegistrarEntrada, RegistrarResposta } from '../shared/tipos';
import { DEV, esperarServidor } from './comum.mjs';

const cidadeId = 'sao-jose-do-rio-pardo';
await esperarServidor(DEV.servidor, 3).catch(() => {
  console.error('Ligue primeiro o ambiente de teste, em outra janela: npm run dev');
  process.exit(1);
});

/** Cada um guarda o próprio cookie, como um aparelho. */
function morador() {
  let cookie = '';
  const enviar = async <R>(acao: string, dados: object): Promise<R> => {
    const r = await fetch(`http://127.0.0.1:${DEV.servidor}/api/${acao}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ cidadeId, ...dados }),
    });
    cookie = r.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
    const corpo = (await r.json()) as R & { mensagem?: string };
    if (!r.ok) throw new Error(`${acao}: ${corpo.mensagem}`);
    return corpo;
  };
  return {
    registrar: (e: Omit<RegistrarEntrada, 'cidadeId'>) => enviar<RegistrarResposta>('registrarOcorrencia', e),
    confirmar: (ocorrenciaId: string, voto: ConfirmarEntrada['voto']) => enviar('confirmarOcorrencia', { ocorrenciaId, voto }),
  };
}

const relatos: { e: Omit<RegistrarEntrada, 'cidadeId'>; mais: number; resolver?: boolean }[] = [
  { e: { categoria: 'agua', bairroId: 'vila-formosa', descricao: 'Acabou por volta das 14h, a rua toda está sem.' }, mais: 13 },
  { e: { categoria: 'agua', bairroId: 'vila-pereira' }, mais: 5 },
  { e: { categoria: 'agua', bairroId: 'centro', noPonto: true, local: { lat: -21.5962, lng: -46.8879 }, descricao: 'A praça está sem água, nem o bebedouro funciona.' }, mais: 1 },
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

const gente = Array.from({ length: 16 }, morador);
for (const [i, r] of relatos.entries()) {
  const autor = gente[i % gente.length];
  const res = await autor.registrar({ ...r.e, ehOutroProblema: true });
  const outros = gente.filter((g) => g !== autor).slice(0, r.mais);
  await Promise.all(outros.map((g) => g.confirmar(res.ocorrenciaId, 'continua')));
  if (r.resolver) for (const g of outros.slice(0, 2)) await g.confirmar(res.ocorrenciaId, 'resolvido');
  console.log(`${res.resultado}: ${r.e.categoria} em ${r.e.bairroId}, +${r.mais}${r.resolver ? ', resolvido' : ''}`);
}
