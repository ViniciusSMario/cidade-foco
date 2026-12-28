import type { TokenMessage } from 'firebase-admin/messaging';
import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { perguntarParadas } from '../../functions/src/agendadas/perguntas';
import { HOSTING, aquecer, criarCidade, db, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-perguntas';
const H = 3_600_000;
type Pessoa = Awaited<ReturnType<typeof pessoa>>;

beforeAll(() =>
  Promise.all([criarCidade(C), aquecer('registrarOcorrencia', 'confirmarOcorrencia', 'salvarInscricao', 'responderPergunta')]),
);
afterAll(fecharTudo);

const token = (p: Pessoa) => `aparelho-${p.uid}`.padEnd(30, '0');
const ligar = (p: Pessoa, perguntas = true) =>
  p.chamar('salvarInscricao', { token: token(p), bairros: [], categorias: perguntas ? [] : ['agua'], comunicados: false, perguntas });
const gente = async (n: number) => {
  const l = await Promise.all(Array.from({ length: n }, () => pessoa(C)));
  await Promise.all(l.map((p) => ligar(p)));
  return l;
};
/** Como se o relato e as respostas tivessem sido feitos horas atrás. */
const envelhecer = async (id: string, horas: number) => {
  const antes = Timestamp.fromMillis(Date.now() - horas * H);
  const oc = db.doc(`cidades/${C}/ocorrencias/${id}`);
  await oc.update({ ultimoRelatoEm: antes, perguntarEm: Timestamp.fromMillis(Date.now() - 1000), perguntadaEm: null });
  for (const d of (await oc.collection('confirmacoes').get()).docs) await d.ref.update({ em: antes });
};
/** Roda a tarefa e devolve só as notificações deste relato: outros arquivos de teste usam o mesmo banco. */
const rodada = async (id: string, sumiu: (t: string) => boolean = () => false) => {
  const enviadas: TokenMessage[] = [];
  await perguntarParadas(Date.now(), async (m) => {
    enviadas.push(...m);
    return m.map((x) => sumiu(x.token));
  });
  return enviadas.filter((m) => m.data!.caminho.endsWith(id));
};
const responder = async (chave: string, voto: string) => {
  const r = await fetch(`${HOSTING}/responder`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chave, voto }),
  });
  return { http: r.status, ...((await r.json()) as { status?: string; faltam?: number; relatos?: number; mensagem?: string }) };
};

describe('"já voltou?"', () => {
  it('chega só a quem relatou, não respondeu e aceita perguntas, uma vez por rodada', async () => {
    const [ana, beto, caio, duda, curioso] = await gente(5);
    await ligar(duda, false);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b0' });
    for (const p of [beto, caio, duda]) await p.votar(id, 'continua');
    await envelhecer(id, 7);
    await caio.votar(id, 'resolvido');

    const m = await rodada(id);
    expect(m.map((x) => x.token).sort()).toEqual([token(ana), token(beto)].sort());
    expect(m.some((x) => x.token === token(curioso))).toBe(false);
    expect(m[0].data).toMatchObject({
      titulo: 'A água já voltou?',
      corpo: 'Falta de água, Bairro 0. 1 pessoa já disse que sim.',
      sim: 'A água voltou',
      nao: 'Ainda não',
    });
    expect(JSON.stringify(m[0].data)).not.toContain(ana.uid);
    // A chave em si nunca fica no banco
    expect((await db.doc(`perguntas/${m[0].data!.chave}`).get()).exists).toBe(false);
    expect(await rodada(id)).toHaveLength(0);
    expect((await ler(C, id))!.perguntarEm.toMillis()).toBeGreaterThan(Date.now() + 2 * H);
  });

  it('"voltou" pelo botão da notificação fecha o relato, e a chave vale uma vez', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'energia', bairroId: 'b1' });
    await envelhecer(id, 4);
    const [m] = await rodada(id);
    expect(await responder(m.data!.chave, 'resolvido')).toMatchObject({ http: 200, status: 'resolvida', faltam: 0 });
    expect((await ler(C, id))!.status).toBe('resolvida');
    expect((await responder(m.data!.chave, 'continua')).http).toBe(410);
  });

  it('"ainda não" renova o prazo sem contar a pessoa de novo', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b2' });
    await envelhecer(id, 7);
    const [m] = await rodada(id);
    expect(await responder(m.data!.chave, 'continua')).toMatchObject({ http: 200, status: 'aberta', relatos: 1 });
    const oc = (await ler(C, id))!;
    expect(oc.ultimoRelatoEm.toMillis()).toBeGreaterThan(Date.now() - 60_000);
    expect(oc.perguntarEm.toMillis()).toBeGreaterThan(Date.now() + 5.9 * H);
  });

  it('um "voltou" de vizinho adianta a pergunta aos outros, sem repetir se ele mudar de ideia', async () => {
    const [ana, beto, caio] = await gente(3);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    await beto.votar(id, 'continua');
    expect(await rodada(id)).toHaveLength(0);
    await caio.votar(id, 'resolvido');
    const m = await rodada(id);
    expect(m).toHaveLength(2);
    await caio.votar(id, 'continua');
    await caio.votar(id, 'resolvido');
    expect(await rodada(id)).toHaveLength(0);
    // Quem responde completa a conta e fecha
    expect(await responder(m[0].data!.chave, 'resolvido')).toMatchObject({ status: 'resolvida' });
  });

  it('não pergunta sobre relato oculto, nem prestes a encerrar por prazo', async () => {
    const [ana] = await gente(1);
    const a = await ana.registrar({ categoria: 'agua', bairroId: 'b4' });
    const b = await ana.registrar({ categoria: 'agua', bairroId: 'b5' });
    await envelhecer(a.ocorrenciaId, 7);
    await db.doc(`cidades/${C}/ocorrencias/${a.ocorrenciaId}`).update({ visivel: false });
    await envelhecer(b.ocorrenciaId, 24.2);
    expect(await rodada(a.ocorrenciaId)).toHaveLength(0);
    expect(await rodada(b.ocorrenciaId)).toHaveLength(0);
  });

  it('esquece o aparelho que não existe mais', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b6' });
    await envelhecer(id, 7);
    expect(await rodada(id, (t) => t === token(ana))).toHaveLength(1);
    expect((await db.doc(`cidades/${C}/inscricoes/${ana.uid}`).get()).exists).toBe(false);
  });

  it('recusa chave inventada, voto estranho, chave vencida e quem foi bloqueado', async () => {
    expect((await responder('x'.repeat(43), 'resolvido')).http).toBe(410);
    expect((await responder('curta', 'resolvido')).http).toBe(410);
    expect((await fetch(`${HOSTING}/responder`)).status).toBe(405);

    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await envelhecer(id, 7);
    const [m] = await rodada(id);
    expect((await responder(m.data!.chave, 'apagar')).http).toBe(410);
    await db.doc(`cidades/${C}/bloqueados/${ana.uid}`).set({ em: Timestamp.now() });
    expect((await responder(m.data!.chave, 'resolvido')).http).toBe(403);
    await db.doc(`cidades/${C}/bloqueados/${ana.uid}`).delete();
    const minhas = await db.collection('perguntas').where('uid', '==', ana.uid).get();
    await minhas.docs[0].ref.update({ expiraEm: Timestamp.fromMillis(Date.now() - 1000) });
    expect((await responder(m.data!.chave, 'resolvido')).http).toBe(410);
    expect((await ler(C, id))!.status).toBe('aberta');
  });
});
