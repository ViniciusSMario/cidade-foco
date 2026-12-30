import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encerrarParadas } from '../../servidor/tarefas/limpeza';
import { CENTRO, SITE, aparelhoFalso, ate, banco, criarCidade, erro, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-relatos';
const gente = (n: number) => Promise.all(Array.from({ length: n }, () => pessoa(C)));
const buraco = (bairroId: string, lat: number, lng = CENTRO.lng) =>
  ({ categoria: 'buracos', bairroId, gravidade: 'grave', local: { lat, lng } }) as const;

beforeAll(() => criarCidade(C));
afterAll(fecharTudo);

describe('água e energia', () => {
  it('guardam a posição do bairro, nunca a enviada, e nada que identifique a pessoa chega ao site', async () => {
    const [ana] = await gente(1);
    const r = await ana.registrar({ categoria: 'agua', bairroId: 'b0', local: { lat: -21.61234, lng: -46.88123 }, descricao: 'Moro na casa 12, (19) 99123-4567' });
    expect(r.resultado).toBe('criada');
    const oc = (await ler(C, r.ocorrenciaId))!;
    expect(oc.local).toEqual({ lat: -21.6, lng: -46.89 });
    expect(oc.descricao).toBe('Moro na casa [removido], [removido]');
    expect(oc.autorUid).toBe(ana.uid());
    const caminho = `/api/cidades/${C}/ocorrencias/${r.ocorrenciaId}`;
    // Só a própria pessoa recebe de volta o que disse
    expect(await ana.ler(caminho)).toMatchObject({ minha: { autor: true, relatou: true } });
    const [vizinha] = await gente(1);
    await vizinha.registrar({ categoria: 'agua', bairroId: 'b13' });
    expect(await vizinha.ler(caminho)).toMatchObject({ minha: null });
    const detalhe = await (await vizinha.pedir(caminho)).text();
    for (const texto of [detalhe, JSON.stringify(await ana.mapa())]) {
      expect(texto).toContain(r.ocorrenciaId);
      expect(texto).not.toContain(oc.autorUid);
      expect(texto).not.toContain(oc.autorRede);
      expect(texto).not.toMatch(/autor|denuncias|mantida|perguntarEm/i);
    }
  });

  it('somam vizinhos no mesmo relato, uma vez por pessoa', async () => {
    const [ana, beto] = await gente(2);
    const a = await ana.registrar({ categoria: 'energia', bairroId: 'b1' });
    const b = await beto.registrar({ categoria: 'energia', bairroId: 'b1' });
    expect(b).toMatchObject({ resultado: 'somada', ocorrenciaId: a.ocorrenciaId, relatos: 2 });
    expect(await beto.registrar({ categoria: 'energia', bairroId: 'b1' })).toMatchObject({ relatos: 2, jaTinhaRelatado: true });
  });

  it('vinte vizinhos relatando no mesmo instante viram uma ocorrência só', async () => {
    const todos = await gente(20);
    const r = await Promise.all(todos.map((p) => p.registrar({ categoria: 'agua', bairroId: 'b2' })));
    expect(new Set(r.map((x) => x.ocorrenciaId)).size).toBe(1);
    expect((await ler(C, r[0].ocorrenciaId))!.relatos).toBe(20);
    const m = await todos[0].mapa();
    expect(m.resumos.find((x) => x.id === 'b2')).toMatchObject({ bairroNome: 'Bairro 2', abertas: { agua: 1 }, relatos: { agua: 20 }, totalAbertas: 1, totalRelatos: 20, resolvidas: 0 });
  });

  it('quem relatou sozinho pode fechar; com mais gente, precisa de duas pessoas', async () => {
    const [ana, beto, caio] = await gente(3);
    const so = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    expect((await ana.votar(so.ocorrenciaId, 'resolvido')).status).toBe('resolvida');

    const r = await ana.registrar({ categoria: 'energia', bairroId: 'b3' });
    await beto.votar(r.ocorrenciaId, 'continua');
    expect(await caio.votar(r.ocorrenciaId, 'resolvido')).toMatchObject({ status: 'aberta', faltam: 1 });
    expect(await caio.votar(r.ocorrenciaId, 'resolvido')).toMatchObject({ status: 'aberta', faltam: 1 });
    expect((await beto.votar(r.ocorrenciaId, 'resolvido')).status).toBe('resolvida');
    await expect(caio.votar(r.ocorrenciaId, 'continua')).rejects.toEqual(erro('fora-de-hora'));

    const minhas = await beto.ler<Record<string, object>>(`/api/minhas?ids=${r.ocorrenciaId},${so.ocorrenciaId}`);
    expect(minhas).toEqual({ [r.ocorrenciaId]: expect.objectContaining({ autor: false, relatou: true, resolvido: true }) });
    expect((await beto.ler<{ id: string }[]>(`/api/cidades/${C}/resolvidas`)).map((o) => o.id)).toEqual(expect.arrayContaining([r.ocorrenciaId, so.ocorrenciaId]));
    expect((await beto.mapa()).abertas.some((o) => o.id === r.ocorrenciaId)).toBe(false);
  });
});

describe('água e energia em um lugar só', () => {
  const praca = (bairroId: string, lat: number, categoria: 'agua' | 'energia' = 'agua') =>
    ({ categoria, bairroId, noPonto: true, local: { lat, lng: CENTRO.lng }, descricao: 'Na praça' }) as const;
  it('guarda o ponto, aceita foto e não se mistura com a falta no bairro', async () => {
    const [ana, beto, caio] = await gente(3);
    const bairro = await caio.registrar({ categoria: 'agua', bairroId: 'b12' });
    const r = await ana.registrar(praca('b12', -21.57012));
    expect(r.resultado).toBe('criada');
    expect(await ler(C, r.ocorrenciaId)).toMatchObject({ noPonto: true, local: { lat: -21.5701, lng: CENTRO.lng }, bairroId: 'b12' });
    expect(await ler(C, bairro.ocorrenciaId)).toMatchObject({ noPonto: false });
    // Quem relata a falta no bairro soma no relato do bairro, e não no da praça
    expect(await beto.registrar({ categoria: 'agua', bairroId: 'b12' })).toMatchObject({ resultado: 'somada', ocorrenciaId: bairro.ocorrenciaId });
    // Outra pessoa na mesma praça é avisada do relato que já existe
    expect(await beto.registrar(praca('b12', -21.5702))).toMatchObject({ resultado: 'parecida', ocorrenciaId: r.ocorrenciaId });
    const m = await ana.mapa();
    expect(m.abertas.find((o) => o.id === r.ocorrenciaId)).toMatchObject({ noPonto: true });
    const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#888' } }).jpeg().toBuffer();
    expect(await ana.enviarFoto(r.ocorrenciaId, jpg)).toEqual({ emAnalise: true });
    expect(await caio.enviarFoto(bairro.ocorrenciaId, jpg)).toEqual({ emAnalise: true });
  });
  it('o relato do bairro no mesmo lugar não conta como repetido', async () => {
    const [ana, beto] = await gente(2);
    // b13 fica bem no ponto marcado
    const bairro = await ana.registrar({ categoria: 'energia', bairroId: 'b13' });
    const { local } = (await ler(C, bairro.ocorrenciaId))!;
    expect(await beto.registrar(praca('b13', local.lat, 'energia'))).toMatchObject({ resultado: 'criada' });
  });
  it('exige o ponto, dentro da cidade', async () => {
    const [ana] = await gente(1);
    await expect(ana.registrar({ ...praca('b12', -21.57), local: undefined })).rejects.toEqual(erro('dados-invalidos'));
    await expect(ana.registrar(praca('b12', -23.5))).rejects.toEqual(erro('dados-invalidos'));
  });
  it('fica no mapa por 15 dias sem confirmação, e não por 24 horas', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: novo } = await ana.registrar(praca('b11', -21.53));
    const { ocorrenciaId: velho } = await ana.registrar(praca('b11', -21.54));
    const parado = (id: string, dias: number) => banco.mudar('UPDATE ocorrencias SET ultimo_relato_em = ? WHERE id = ?', [Date.now() - dias * 86_400_000, id]);
    await parado(novo, 14);
    await parado(velho, 15.1);
    await encerrarParadas();
    expect([(await ler(C, novo))!.status, (await ler(C, velho))!.status]).toEqual(['aberta', 'encerrada']);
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
    const ruim = (e: object) => expect(ana.registrar(e as never)).rejects.toEqual(erro('dados-invalidos'));
    await ruim({ categoria: 'buracos', bairroId: 'b4', local: CENTRO });
    await ruim({ categoria: 'buracos', bairroId: 'b4', gravidade: 'leve' });
    await ruim({ categoria: 'terrenos', bairroId: 'b4', local: CENTRO, situacoes: [] });
    await ruim(buraco('b4', -23.5));
    await ruim({ categoria: 'agua', bairroId: 'nao-existe' });
    await ruim({ categoria: 'barulho', bairroId: 'b4' });
    await ruim({ categoria: ['agua'], bairroId: { b4: 1 } });
  });
});

describe('lixo acumulado', () => {
  const lixo = (lat: number) => ({ categoria: 'lixo', bairroId: 'b7', local: { lat, lng: CENTRO.lng } }) as const;
  it('só pede o ponto, e ignora gravidade e situação de terreno', async () => {
    const [ana] = await gente(1);
    const r = await ana.registrar({ ...lixo(-21.655), gravidade: 'grave', situacoes: ['lixo'] });
    expect((await ler(C, r.ocorrenciaId))!).toMatchObject({ categoria: 'lixo', gravidade: null, situacoes: [], status: 'aberta' });
    await expect(ana.registrar({ categoria: 'lixo', bairroId: 'b7' })).rejects.toEqual(erro('dados-invalidos'));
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
    await expect(ana.registrar(buraco('b5', -21.55))).rejects.toEqual(erro('muitos-envios'));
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
    await expect(b.votar(ocorrenciaId, 'continua')).rejects.toEqual(erro('nao-encontrado'));
    await expect(b.ler(`/api/cidades/${C}/ocorrencias/${ocorrenciaId}`)).rejects.toEqual(erro('nao-encontrado'));
    expect((await b.mapa()).abertas.some((o) => o.id === ocorrenciaId)).toBe(false);
  });
  it('várias sessões da mesma rede não fecham nem escondem o relato dos outros', async () => {
    const [ana, beto, x, y, z] = await gente(5);
    const casa = 'endereço inventado, 203.0.113.50'.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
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
    // Fechou: de que rede veio cada um é esquecido
    for (const t of ['confirmacoes', 'denuncias'])
      expect(await banco.linhas(`SELECT uid FROM ${t} WHERE ocorrencia_id = ? AND rede IS NOT NULL`, [ocorrenciaId])).toEqual([]);
    expect((await ler(C, ocorrenciaId))!.autorRede).toBeNull();
  });
  it('inventar o começo do cabeçalho não cria uma rede nova no limite', async () => {
    const [ana] = await gente(1);
    const redes = () => banco.linhas<{ id: string; n: number }>("SELECT id, n FROM limites WHERE id LIKE 'visitar\\_r\\_%'");
    const antes = (await redes()).map((l) => l.id);
    for (const falso of ['198.51.100.1', '198.51.100.2', 'texto'])
      await ana.chamarDe(`${falso}, 203.0.113.99`, 'contarVisita', { primeiraDoDia: true, aparelhoNovo: true });
    const novas = (await redes()).filter((l) => !antes.includes(l.id));
    expect(novas.map((l) => l.n)).toEqual([3]);
  });
  it('depois que a administração revisa, denúncias novas não tiram do ar sozinhas', async () => {
    const [ana, ...outros] = await gente(7);
    const admin = await pessoa(C, { papel: 'cidade', cidades: [C] });
    const { ocorrenciaId } = await ana.registrar({ categoria: 'energia', bairroId: 'b9' });
    for (const p of outros.slice(0, 3)) await p.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(false);
    const avisos = () => banco.linhas('SELECT * FROM avisos WHERE cidade_id = ? AND id LIKE ?', [C, `${ocorrenciaId}_escondida%`]);
    expect((await ate(avisos, (l) => l.length > 0))[0]).toMatchObject({ para_admin: 1, titulo: 'Relato saiu do ar por denúncias' });
    expect((await admin.detalheAdmin(ocorrenciaId)).autoria).toMatchObject({ temAutor: true, denuncias: [{ motivo: 'não existe' }, {}, {}] });
    await admin.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: true });
    for (const p of outros.slice(3)) await p.denunciar(ocorrenciaId);
    expect((await ler(C, ocorrenciaId))!).toMatchObject({ visivel: true, denuncias: 3 });
  });
  it('muitos votos ao mesmo tempo fecham o relato uma vez só', async () => {
    const todos = await gente(10);
    const { ocorrenciaId } = await todos[0].registrar({ categoria: 'energia', bairroId: 'b10' });
    await Promise.all(todos.slice(1).map((p) => p.votar(ocorrenciaId, 'continua')));
    expect((await ler(C, ocorrenciaId))!.relatos).toBe(10);
    const r = await Promise.all(todos.map((p) => p.votar(ocorrenciaId, 'resolvido')));
    expect(r.some((x) => x.status === 'resolvida')).toBe(true);
    expect(await banco.linhas("SELECT id FROM historico WHERE ocorrencia_id = ? AND para = 'resolvida'", [ocorrenciaId])).toHaveLength(1);
  });
  it('só quem envia ganha um código de aparelho; quem só olha, não', async () => {
    const [ana] = await gente(1);
    await ana.mapa();
    await ana.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: true });
    expect(ana.cookies.size).toBe(0);
    await ana.registrar({ categoria: 'agua', bairroId: 'b11' });
    expect([...ana.cookies.keys()]).toEqual(['aparelho']);
    const r = await fetch(`${SITE}/api/minhas?ids=abcdefg`);
    expect(await r.json()).toEqual({});
  });
});

describe('avisos e prazo', () => {
  it('avisa quem pediu, uma vez quando surge e uma vez quando resolve', async () => {
    // Cidade própria: aqui em cima já houve faltas de água bastantes para chegar ao teto de avisos
    await criarCidade('cidade-avisos');
    const [ana, beto, doBairro, daCidade, outroBairro, outraCategoria] = await Promise.all(Array.from({ length: 6 }, () => pessoa('cidade-avisos')));
    const seguir = (p: typeof ana, bairros: string[], categorias: string[]) =>
      p.chamar('salvarInscricao', { aparelho: aparelhoFalso('x'), bairros, categorias, comunicados: false });
    await Promise.all([seguir(doBairro, ['b7'], ['agua']), seguir(daCidade, [], ['agua', 'lixo']), seguir(outroBairro, ['b8'], ['agua']), seguir(outraCategoria, [], ['energia'])]);

    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await beto.votar(ocorrenciaId, 'continua');
    await ana.votar(ocorrenciaId, 'resolvido');
    await beto.votar(ocorrenciaId, 'resolvido');
    const meus = () =>
      banco.linhas<{ titulo: string; aparelhos: number }>("SELECT titulo, aparelhos FROM avisos WHERE id LIKE ? AND para_admin = 0 AND situacao <> 'enviando' ORDER BY titulo", [`${ocorrenciaId}%`]);
    await ate(meus, (l) => l.length >= 2);
    await new Promise((r) => setTimeout(r, 300));
    expect(await meus()).toEqual([{ titulo: 'A água voltou: Bairro 7', aparelhos: 2 }, { titulo: 'Falta de água: Bairro 7', aparelhos: 2 }]);
  });
  it('sem novos relatos, encerra sem dizer que resolveu; obra em andamento fica', async () => {
    const [ana] = await gente(1);
    const agua = await ana.registrar({ categoria: 'agua', bairroId: 'b8' });
    const bur = await ana.registrar(buraco('b8', -21.51));
    const obra = await ana.registrar(buraco('b8', -21.52));
    const por = (id: string, dias: number, status = 'aberta') =>
      banco.mudar('UPDATE ocorrencias SET ultimo_relato_em = ?, status = ? WHERE id = ?', [Date.now() - dias * 86_400_000, status, id]);
    await por(agua.ocorrenciaId, 1.05);
    await por(bur.ocorrenciaId, 200);
    await por(obra.ocorrenciaId, 200, 'em_andamento');
    await encerrarParadas();
    const status = async (id: string) => (await ler(C, id))!.status;
    expect(await status(agua.ocorrenciaId)).toBe('encerrada');
    expect(await status(bur.ocorrenciaId)).toBe('encerrada');
    expect(await status(obra.ocorrenciaId)).toBe('em_andamento');
    const l = await banco.uma<{ em: number }>('SELECT apagar_autoria_em em FROM ocorrencias WHERE id = ?', [agua.ocorrenciaId]);
    expect(l!.em).toBeGreaterThan(Date.now() + 170 * 86_400_000);
  });
});
