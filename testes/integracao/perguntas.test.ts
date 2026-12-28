import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Envio } from '../../servidor/base/avisos';
import { perguntarParadas } from '../../servidor/tarefas/perguntas';
import { aparelhoFalso, banco, criarCidade, fecharTudo, ler, navegador, pessoa, Recusa, type Pessoa } from './apoio';

const C = 'cidade-perguntas';
const H = 3_600_000;

beforeAll(() => criarCidade(C));
afterAll(fecharTudo);

const aparelhos = new Map<Pessoa, ReturnType<typeof aparelhoFalso>>();
const endereco = (p: Pessoa) => aparelhos.get(p)!.endpoint;
const ligar = (p: Pessoa, perguntas = true) => {
  aparelhos.set(p, aparelhos.get(p) ?? aparelhoFalso('p'));
  return p.chamar('salvarInscricao', { aparelho: aparelhos.get(p), bairros: [], categorias: perguntas ? [] : ['agua'], comunicados: false, perguntas });
};
const gente = async (n: number) => {
  const l = await Promise.all(Array.from({ length: n }, () => pessoa(C)));
  await Promise.all(l.map((p) => ligar(p)));
  return l;
};
/** Como se o relato e as respostas tivessem sido feitos horas atrás. */
const envelhecer = async (id: string, horas: number) => {
  const antes = Math.round(Date.now() - horas * H);
  await banco.mudar('UPDATE ocorrencias SET ultimo_relato_em = ?, perguntar_em = ?, perguntada_em = NULL WHERE id = ?', [antes, Date.now() - 1000, id]);
  await banco.mudar('UPDATE confirmacoes SET em = ? WHERE ocorrencia_id = ?', [antes, id]);
};
/** Roda a tarefa e devolve só as notificações deste relato: outros arquivos de teste usam o mesmo banco. */
const rodada = async (id: string, sumiu: (endereco: string) => boolean = () => false) => {
  const enviadas: Envio[] = [];
  await perguntarParadas(Date.now(), async (m) => {
    enviadas.push(...m);
    return m.map((x) => sumiu(x.aparelho.endpoint));
  });
  return enviadas.filter((m) => m.dados.caminho.endsWith(id));
};
/** O botão da notificação: sai do service worker, sem depender de cookie. */
const responder = (chave: string, voto: string) =>
  navegador()
    .enviar<{ status: string; faltam: number; relatos: number }>('responderPergunta', { chave, voto })
    .then((r) => ({ http: 200, ...r }))
    .catch((e: Recusa) => ({ http: e.status }));

describe('"já voltou?"', () => {
  it('chega só a quem relatou, não respondeu e aceita perguntas, uma vez por rodada', async () => {
    const [ana, beto, caio, duda, curioso] = await gente(5);
    await ligar(duda, false);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b0' });
    for (const p of [beto, caio, duda]) await p.votar(id, 'continua');
    await envelhecer(id, 7);
    await caio.votar(id, 'resolvido');

    const m = await rodada(id);
    expect(m.map((x) => x.aparelho.endpoint).sort()).toEqual([endereco(ana), endereco(beto)].sort());
    expect(m.some((x) => x.aparelho.endpoint === endereco(curioso))).toBe(false);
    expect(m[0].dados).toMatchObject({
      titulo: 'A água já voltou?',
      corpo: 'Falta de água, Bairro 0. 1 pessoa já disse que sim.',
      sim: 'A água voltou',
      nao: 'Ainda não',
    });
    expect(JSON.stringify(m[0].dados)).not.toContain(ana.uid());
    // A chave em si nunca fica no banco
    const guardadas = await banco.linhas<{ hash: string }>('SELECT hash FROM perguntas WHERE ocorrencia_id = ?', [id]);
    expect(guardadas).toHaveLength(2);
    expect(guardadas.map((g) => g.hash)).not.toContain(m[0].dados.chave);
    expect(await rodada(id)).toHaveLength(0);
    expect((await ler(C, id))!.perguntarEm).toBeGreaterThan(Date.now() + 2 * H);
  });

  it('"voltou" pelo botão da notificação fecha o relato, e a chave vale uma vez', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'energia', bairroId: 'b1' });
    await envelhecer(id, 4);
    const [m] = await rodada(id);
    expect(await responder(m.dados.chave, 'resolvido')).toMatchObject({ http: 200, status: 'resolvida', faltam: 0 });
    expect((await ler(C, id))!.status).toBe('resolvida');
    expect((await responder(m.dados.chave, 'continua')).http).toBe(404);
  });

  it('"ainda não" renova o prazo sem contar a pessoa de novo', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b2' });
    await envelhecer(id, 7);
    const [m] = await rodada(id);
    expect(await responder(m.dados.chave, 'continua')).toMatchObject({ http: 200, status: 'aberta', relatos: 1 });
    const oc = (await ler(C, id))!;
    expect(oc.ultimoRelatoEm).toBeGreaterThan(Date.now() - 60_000);
    expect(oc.perguntarEm).toBeGreaterThan(Date.now() + 5.9 * H);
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
    expect(await responder(m[0].dados.chave, 'resolvido')).toMatchObject({ status: 'resolvida' });
  });

  it('não pergunta sobre relato oculto, nem prestes a encerrar por prazo', async () => {
    const [ana] = await gente(1);
    const a = await ana.registrar({ categoria: 'agua', bairroId: 'b4' });
    const b = await ana.registrar({ categoria: 'agua', bairroId: 'b5' });
    await envelhecer(a.ocorrenciaId, 7);
    await banco.mudar('UPDATE ocorrencias SET visivel = 0 WHERE id = ?', [a.ocorrenciaId]);
    await envelhecer(b.ocorrenciaId, 24.2);
    expect(await rodada(a.ocorrenciaId)).toHaveLength(0);
    expect(await rodada(b.ocorrenciaId)).toHaveLength(0);
  });

  it('esquece o aparelho que não existe mais', async () => {
    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b6' });
    await envelhecer(id, 7);
    expect(await rodada(id, (e) => e === endereco(ana))).toHaveLength(1);
    expect(await ana.ler(`/api/cidades/${C}/inscricao`)).toBeNull();
  });

  it('recusa chave inventada, voto estranho, chave vencida e quem foi bloqueado', async () => {
    expect((await responder('x'.repeat(43), 'resolvido')).http).toBe(404);
    expect((await responder('curta', 'resolvido')).http).toBe(400);

    const [ana] = await gente(1);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await envelhecer(id, 7);
    const [m] = await rodada(id);
    expect((await responder(m.dados.chave, 'apagar')).http).toBe(400);
    await banco.mudar('INSERT INTO bloqueados (cidade_id, uid, ocorrencia_id, por, em, apagar_em) VALUES (?)', [[C, ana.uid(), id, 'x', Date.now(), Date.now() + H]]);
    expect((await responder(m.dados.chave, 'resolvido')).http).toBe(403);
    await banco.mudar('DELETE FROM bloqueados WHERE uid = ?', [ana.uid()]);
    await banco.mudar('UPDATE perguntas SET expira_em = ? WHERE uid = ?', [Date.now() - 1000, ana.uid()]);
    expect((await responder(m.dados.chave, 'resolvido')).http).toBe(404);
    expect((await ler(C, id))!.status).toBe('aberta');
  });
});
