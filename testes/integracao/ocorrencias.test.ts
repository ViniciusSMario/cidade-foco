import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ResumoBairro } from '../../shared/tipos';
import { encerrarParadas } from '../../functions/src/agendadas/limpeza';
import { CENTRO, aquecer, ate, criarCidade, db, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-relatos';
const erro = (codigo: string) => expect.objectContaining({ code: `functions/${codigo}` });
const gente = (n: number) => Promise.all(Array.from({ length: n }, () => pessoa(C)));
const buraco = (bairroId: string, lat: number, lng = CENTRO.lng) =>
  ({ categoria: 'buracos', bairroId, gravidade: 'grave', local: { lat, lng } }) as const;

beforeAll(() => Promise.all([criarCidade(C), aquecer('registrarOcorrencia', 'confirmarOcorrencia', 'denunciarOcorrencia', 'moderarOcorrencia', 'contarVisita')]));
afterAll(fecharTudo);

describe('água e energia', () => {
  it('guardam a posição do bairro, nunca a enviada, e nada que identifique a pessoa', async () => {
    const [ana] = await gente(1);
    const r = await ana.registrar({ categoria: 'agua', bairroId: 'b0', local: { lat: -21.61234, lng: -46.88123 }, descricao: 'Moro na casa 12, (19) 99123-4567' });
    expect(r.resultado).toBe('criada');
    const oc = (await ler(C, r.ocorrenciaId))!;
    expect(oc.local).toEqual({ lat: -21.6, lng: -46.89 });
    expect(oc.descricao).toBe('Moro na casa [removido], [removido]');
    expect(JSON.stringify(oc)).not.toContain(ana.uid);
    expect((await db.doc(`cidades/${C}/ocorrencias/${r.ocorrenciaId}/privado/autoria`).get()).get('uid')).toBe(ana.uid);
  });

  it('somam vizinhos no mesmo relato, uma vez por pessoa', async () => {
    const [ana, beto] = await gente(2);
    const a = await ana.registrar({ categoria: 'energia', bairroId: 'b1' });
    const b = await beto.registrar({ categoria: 'energia', bairroId: 'b1' });
    expect(b).toMatchObject({ resultado: 'somada', ocorrenciaId: a.ocorrenciaId, relatos: 2 });
    expect(await beto.registrar({ categoria: 'energia', bairroId: 'b1' })).toMatchObject({ relatos: 2, jaTinhaRelatado: true });
  });

  it('dez vizinhos relatando no mesmo instante viram uma ocorrência só', async () => {
    const todos = await gente(10);
    const r = await Promise.all(todos.map((p) => p.registrar({ categoria: 'agua', bairroId: 'b2' })));
    expect(new Set(r.map((x) => x.ocorrenciaId)).size).toBe(1);
    expect((await ler(C, r[0].ocorrenciaId))!.relatos).toBe(10);
    const resumo = await ate(
      async () => (await db.doc(`cidades/${C}/resumos/b2`).get()).data() as ResumoBairro | undefined,
      (v) => v?.relatos.agua === 10,
    );
    expect(resumo).toMatchObject({ totalAbertas: 1, totalRelatos: 10, resolvidas: 0 });
    // O emulador abre um processo por chamada simultânea: são dez partidas frias (cada função leva cerca de 1 s)
  }, 90_000);

  it('quem relatou sozinho pode fechar; com mais gente, precisa de duas pessoas', async () => {
    const [ana, beto, caio] = await gente(3);
    const so = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    expect((await ana.votar(so.ocorrenciaId, 'resolvido')).status).toBe('resolvida');

    const r = await ana.registrar({ categoria: 'energia', bairroId: 'b3' });
    await beto.votar(r.ocorrenciaId, 'continua');
    expect(await caio.votar(r.ocorrenciaId, 'resolvido')).toMatchObject({ status: 'aberta', faltam: 1 });
    expect(await caio.votar(r.ocorrenciaId, 'resolvido')).toMatchObject({ status: 'aberta', faltam: 1 });
    expect((await beto.votar(r.ocorrenciaId, 'resolvido')).status).toBe('resolvida');
    await expect(caio.votar(r.ocorrenciaId, 'continua')).rejects.toEqual(erro('failed-precondition'));
  });
});

describe('buracos e terrenos', () => {
  it('avisam quando já existe um parecido perto, e aceitam se for outro', async () => {
    const [ana, beto] = await gente(2);
    const a = await ana.registrar(buraco('b4', -21.62));
    expect(await beto.registrar(buraco('b4', -21.6201))).toMatchObject({ resultado: 'parecida', ocorrenciaId: a.ocorrenciaId });
    expect((await beto.registrar({ ...buraco('b4', -21.6201), ehOutroProblema: true })).resultado).toBe('criada');
    expect((await beto.registrar(buraco('b4', -21.625))).resultado).toBe('criada');
  });
  it('arredondam o ponto', async () => {
    const [ana] = await gente(1);
    const r = await ana.registrar(buraco('b4', -21.6312345, -46.8812345));
    expect((await ler(C, r.ocorrenciaId))!.local).toEqual({ lat: -21.6312, lng: -46.8812 });
  });
  it('recusam dados que faltam, ponto fora da cidade e bairro inexistente', async () => {
    const [ana] = await gente(1);
    const ruim = (e: object) => expect(ana.registrar(e as never)).rejects.toEqual(erro('invalid-argument'));
    await ruim({ categoria: 'buracos', bairroId: 'b4', local: CENTRO });
    await ruim({ categoria: 'buracos', bairroId: 'b4', gravidade: 'leve' });
    await ruim({ categoria: 'terrenos', bairroId: 'b4', local: CENTRO, situacoes: [] });
    await ruim(buraco('b4', -23.5));
    await ruim({ categoria: 'agua', bairroId: 'nao-existe' });
    await ruim({ categoria: 'barulho', bairroId: 'b4' });
  });
});

describe('lixo acumulado', () => {
  const lixo = (lat: number) => ({ categoria: 'lixo', bairroId: 'b7', local: { lat, lng: CENTRO.lng } }) as const;
  it('só pede o ponto, e ignora gravidade e situação de terreno', async () => {
    const [ana] = await gente(1);
    const r = await ana.registrar({ ...lixo(-21.655), gravidade: 'grave', situacoes: ['lixo'] });
    expect((await ler(C, r.ocorrenciaId))!).toMatchObject({ categoria: 'lixo', gravidade: null, situacoes: [], status: 'aberta' });
    await expect(ana.registrar({ categoria: 'lixo', bairroId: 'b7' } as never)).rejects.toEqual(erro('invalid-argument'));
  });
  it('junta os vizinhos do mesmo monte, sem misturar com terreno baldio ao lado', async () => {
    const [ana, beto] = await gente(2);
    const a = await ana.registrar(lixo(-21.66));
    expect(await beto.registrar(lixo(-21.6602))).toMatchObject({ resultado: 'parecida', ocorrenciaId: a.ocorrenciaId });
    expect((await beto.registrar({ ...lixo(-21.6602), categoria: 'terrenos', situacoes: ['lixo'] })).resultado).toBe('criada');
  });
});

describe('abuso', () => {
  it('limita relatos por pessoa na mesma hora', async () => {
    const [ana] = await gente(1);
    for (let i = 0; i < 8; i++) await ana.registrar(buraco('b5', -21.64 + i * 0.003));
    await expect(ana.registrar(buraco('b5', -21.55))).rejects.toEqual(erro('resource-exhausted'));
  });
  it('três denúncias tiram do ar; a mesma pessoa conta uma vez', async () => {
    const [ana, b, c, d] = await gente(4);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b6' });
    await b.denunciar(ocorrenciaId);
    await b.denunciar(ocorrenciaId);
    await c.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!).toMatchObject({ denuncias: 2, visivel: true });
    await d.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(false);
    await expect(b.votar(ocorrenciaId, 'continua')).rejects.toEqual(erro('not-found'));
  });
  it('várias sessões da mesma rede não fecham nem escondem o relato dos outros', async () => {
    const [ana, beto, x, y, z] = await gente(5);
    const casa = 'endereço inventado, 203.0.113.50';
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b9' });
    for (const p of [x, y, z]) {
      expect(await p.chamarDe(casa, 'confirmarOcorrencia', { ocorrenciaId, voto: 'resolvido' })).toMatchObject({ status: 'aberta', votosResolvido: 1, faltam: 1 });
      await p.chamarDe(casa, 'denunciarOcorrencia', { ocorrenciaId, motivo: 'não existe' });
    }
    expect((await ler(C, ocorrenciaId))!).toMatchObject({ status: 'aberta', visivel: true, votosResolvido: 1, denuncias: 3 });
    // Quem volta atrás tira o próprio voto; o da outra sessão continua valendo pela rede
    await x.chamarDe(casa, 'confirmarOcorrencia', { ocorrenciaId, voto: 'continua' });
    expect((await ler(C, ocorrenciaId))!).toMatchObject({ relatos: 2, votosResolvido: 1 });
    // Um vizinho em outra rede completa a conta
    expect((await beto.votar(ocorrenciaId, 'resolvido')).status).toBe('resolvida');
    expect((await db.doc(`cidades/${C}/ocorrencias/${ocorrenciaId}/privado/votos`).get()).exists).toBe(false);
  });
  it('inventar o começo do cabeçalho não cria uma rede nova no limite', async () => {
    const [ana] = await gente(1);
    const redes = async () => (await db.collection('limites').get()).docs.filter((d) => d.id.startsWith('visitar_r_')).map((d) => d.id);
    const antes = await redes();
    for (const falso of ['198.51.100.1', '198.51.100.2', 'texto'])
      await ana.chamarDe(`${falso}, 203.0.113.99`, 'contarVisita', { primeiraDoDia: true, aparelhoNovo: true });
    const novas = (await redes()).filter((id) => !antes.includes(id));
    expect(novas).toHaveLength(1);
    expect((await db.doc(`limites/${novas[0]}`).get()).get('n')).toBe(3);
  });
  it('depois que a administração revisa, denúncias novas não tiram do ar sozinhas', async () => {
    const [ana, ...outros] = await gente(7);
    const admin = await pessoa(C, { papel: 'cidade', cidades: [C] });
    const { ocorrenciaId } = await ana.registrar({ categoria: 'energia', bairroId: 'b9' });
    for (const p of outros.slice(0, 3)) await p.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(false);
    const avisos = async () =>
      (await db.collection(`cidades/${C}/avisos`).get()).docs.filter((d) => d.id.startsWith(`${ocorrenciaId}_escondida`));
    expect((await ate(avisos, (l) => l.length > 0))[0].data()).toMatchObject({ paraAdmin: true, titulo: 'Relato saiu do ar por denúncias' });
    await admin.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: true });
    for (const p of outros.slice(3)) await p.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!).toMatchObject({ visivel: true, denuncias: 3 });
  });
  it('muitos votos ao mesmo tempo fecham o relato uma vez só', async () => {
    const todos = await gente(5);
    const { ocorrenciaId } = await todos[0].registrar({ categoria: 'energia', bairroId: 'b10' });
    await Promise.all(todos.slice(1).map((p) => p.votar(ocorrenciaId, 'continua')));
    const r = await Promise.all(todos.map((p) => p.votar(ocorrenciaId, 'resolvido')));
    expect(r.some((x) => x.status === 'resolvida')).toBe(true);
    const h = await db.collection(`cidades/${C}/ocorrencias/${ocorrenciaId}/historico`).get();
    expect(h.docs.filter((d) => d.get('para') === 'resolvida')).toHaveLength(1);
  }, 60_000);
  it('sem sessão não registra', async () => {
    const r = await fetch('http://127.0.0.1:5211/demo-cidade-alerta-teste/southamerica-east1/registrarOcorrencia', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ data: { cidadeId: C, bairroId: 'b6', categoria: 'agua' } }),
    });
    expect(r.status).toBe(401);
  });
});

describe('avisos e prazo', () => {
  it('avisa uma vez quando surge e uma vez quando resolve', async () => {
    const [ana, beto] = await gente(2);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await beto.votar(ocorrenciaId, 'continua');
    await ana.votar(ocorrenciaId, 'resolvido');
    await beto.votar(ocorrenciaId, 'resolvido');
    const meus = async () =>
      (await db.collection(`cidades/${C}/avisos`).get()).docs.filter((d) => d.id.startsWith(ocorrenciaId) && !d.get('paraAdmin'));
    await ate(meus, (l) => l.length >= 2);
    await new Promise((r) => setTimeout(r, 800));
    const l = await meus();
    expect(l.map((d) => d.get('titulo')).sort()).toEqual(['A água voltou: Bairro 7', 'Falta de água: Bairro 7']);
    expect(l[0].get('topicos')).toEqual([`oc_${C}_b7_agua`, `oc_${C}_~todos_agua`]);
  });
  it('sem novos relatos, encerra sem dizer que resolveu; obra em andamento fica', async () => {
    const [ana] = await gente(1);
    const agua = await ana.registrar({ categoria: 'agua', bairroId: 'b8' });
    const bur = await ana.registrar(buraco('b8', -21.51));
    const obra = await ana.registrar(buraco('b8', -21.52));
    const velho = Timestamp.fromMillis(Date.now() - 200 * 86_400_000);
    const por = (id: string, d: object) => db.doc(`cidades/${C}/ocorrencias/${id}`).update(d);
    await por(agua.ocorrenciaId, { ultimoRelatoEm: Timestamp.fromMillis(Date.now() - 25 * 3_600_000) });
    await por(bur.ocorrenciaId, { ultimoRelatoEm: velho });
    await por(obra.ocorrenciaId, { ultimoRelatoEm: velho, status: 'em_andamento' });
    await encerrarParadas();
    const status = async (id: string) => (await ler(C, id))!.status;
    expect(await status(agua.ocorrenciaId)).toBe('encerrada');
    expect(await status(bur.ocorrenciaId)).toBe('encerrada');
    expect(await status(obra.ocorrenciaId)).toBe('em_andamento');
    const autoria = await db.doc(`cidades/${C}/ocorrencias/${agua.ocorrenciaId}/privado/autoria`).get();
    expect((autoria.get('apagarEm') as Timestamp).toMillis()).toBeGreaterThan(Date.now() + 170 * 86_400_000);
  });
});
