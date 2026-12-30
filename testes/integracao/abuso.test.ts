import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consumirLimite } from '../../servidor/base/limite';
import { apagarVencidos } from '../../servidor/tarefas/limpeza';
import { LIMITES_USO, MAX_AVISOS_HORA } from '../../shared/regras';
import { CENTRO, aparelhoFalso, ate, banco, criarCidade, erro, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-abuso';
const DIA = 86_400_000;
const lixo = (bairroId: string, lat: number) => ({ categoria: 'lixo', bairroId, local: { lat, lng: CENTRO.lng } }) as const;
const emDias = (ms: number) => Math.round((ms - Date.now()) / DIA);
const passaram = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'fulfilled').length;

beforeAll(() => criarCidade(C));
afterAll(fecharTudo);

describe('limite de uso', () => {
  it('uma rajada não passa do limite, nem da pessoa nem da rede', async () => {
    const aoMesmoTempo = (n: number, f: () => Promise<void>) => Promise.allSettled(Array.from({ length: n }, f));
    const daPessoa = await aoMesmoTempo(30, () => consumirLimite('registrar', 'rajada', null));
    expect(passaram(daPessoa)).toBeLessThanOrEqual(LIMITES_USO.registrar.porPessoaHora);
    const daRede = await aoMesmoTempo(80, () => consumirLimite('criarNoMapa', null, '203.0.113.7'));
    expect(passaram(daRede)).toBeLessThanOrEqual(LIMITES_USO.criarNoMapa.porRedeHora);
    // Um de cada vez, cabe exatamente o combinado
    for (let i = 0; i < LIMITES_USO.registrar.porPessoaHora; i++) await consumirLimite('registrar', 'calma', null);
    await expect(consumirLimite('registrar', 'calma', null)).rejects.toMatchObject({ codigo: 'muitos-envios' });
  });

  it('uma rede não enche o mapa em um dia, mas continua relatando falta de água', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    const rede = '203.0.113.77';
    const diarios = async () =>
      (await banco.linhas<{ id: string }>("SELECT id FROM limites WHERE id LIKE 'criarNoMapa\\_r\\_%'")).map((l) => l.id).filter((id) => /_d\d+$/.test(id));
    const antes = await diarios();
    await ana.chamarDe(rede, 'registrarOcorrencia', lixo('b0', -21.6));
    const [doDia] = (await diarios()).filter((id) => !antes.includes(id));
    await banco.mudar('UPDATE limites SET n = ? WHERE id = ?', [LIMITES_USO.criarNoMapa.porRedeDia, doDia]);
    await expect(beto.chamarDe(rede, 'registrarOcorrencia', lixo('b0', -21.61))).rejects.toEqual(erro('muitos-envios'));
    expect(await beto.chamarDe(rede, 'registrarOcorrencia', { categoria: 'agua', bairroId: 'b0' })).toMatchObject({ resultado: 'criada' });
    expect(await beto.chamarDe('203.0.113.78', 'registrarOcorrencia', lixo('b0', -21.61))).toMatchObject({ resultado: 'criada' });
  });
});

describe('avisos aos moradores', () => {
  it('param no teto por hora, primeiro no bairro e depois na cidade', async () => {
    const [ana, doBairro, daCidade] = await Promise.all([pessoa(C), pessoa(C), pessoa(C)]);
    const seguir = (p: typeof ana, bairros: string[]) =>
      p.chamar('salvarInscricao', { aparelho: aparelhoFalso('x'), bairros, categorias: ['buracos', 'agua'], comunicados: false });
    await Promise.all([seguir(doBairro, ['b1']), seguir(daCidade, [])]);
    const total = MAX_AVISOS_HORA.cidade + 1;
    const ids: string[] = [];
    // Só este teste usa buracos: o teto é por categoria, e os relatos de lixo dos outros testes contariam aqui
    for (let i = 0; i < total; i++)
      ids.push((await ana.registrar({ ...lixo('b1', -21.62 - i * 0.004), categoria: 'buracos', gravidade: 'leve' })).ocorrenciaId);
    const avisosDe = (l: string[]) =>
      banco.linhas<{ aparelhos: number; situacao: string }>("SELECT aparelhos, situacao FROM avisos WHERE id IN (?) AND situacao <> 'enviando'", [l.map((id) => `${id}_nova`)]);
    const avisos = await ate(() => avisosDe(ids), (l) => l.length === total);
    const com = (n: number) => avisos.filter((a) => a.situacao === 'simulado' && a.aparelhos === n).length;
    expect(com(2)).toBe(MAX_AVISOS_HORA.bairro);
    expect(com(1)).toBe(MAX_AVISOS_HORA.cidade - MAX_AVISOS_HORA.bairro);
    expect(avisos.filter((a) => a.situacao === 'acima do teto')).toHaveLength(1);
    // Outra categoria tem a própria conta: buraco falso não cala a falta de água
    const agua = await ana.registrar({ categoria: 'agua', bairroId: 'b1' });
    expect(await ate(() => avisosDe([agua.ocorrenciaId]), (l) => l.length === 1)).toEqual([{ aparelhos: 2, situacao: 'simulado' }]);
  });
});

describe('relatos ocultos', () => {
  it('não atrapalham a soma dos vizinhos no relato que está no ar', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'energia', bairroId: 'b2' });
    await banco.mudar(
      `INSERT INTO ocorrencias SELECT CONCAT('000000', n.n), cidade_id, bairro_id, bairro_nome, categoria, descricao, gravidade, situacoes, lat, lng, celula,
         status, 0, relatos, votos_resolvido, denuncias, criada_em, atualizada_em, ultimo_relato_em, perguntar_em, perguntada_em, resolvida_em,
         autor_uid, autor_rede, fotos_enviadas, mantida, apagar_autoria_em, no_ponto
       FROM ocorrencias, (SELECT 1 n UNION SELECT 2 UNION SELECT 3) n WHERE id = ?`,
      [ocorrenciaId],
    );
    expect(await beto.registrar({ categoria: 'energia', bairroId: 'b2' })).toMatchObject({ resultado: 'somada', ocorrenciaId });
  });
});

describe('dados de quem relata e confirma', () => {
  it('têm data para sumir: o relato, o voto e a suspensão', async () => {
    const [ana, beto, admin] = await Promise.all([pessoa(C), pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] })]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    await beto.votar(ocorrenciaId, 'continua');
    const prazo = async (tabela: string, uid: string) => emDias((await banco.uma<{ em: number }>(`SELECT apagar_em em FROM ${tabela} WHERE uid = ?`, [uid]))!.em);
    expect(await prazo('confirmacoes', ana.uid())).toBe(180);
    expect(await prazo('confirmacoes', beto.uid())).toBe(180);
    await beto.votar(ocorrenciaId, 'resolvido');
    expect(await prazo('confirmacoes', beto.uid())).toBe(180);
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    expect(await prazo('bloqueados', ana.uid())).toBe(180);
  });
  it('e somem de verdade quando a data chega, sem apagar o relato', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await beto.denunciar(id);
    await ana.votar(id, 'resolvido');
    await banco.mudar('UPDATE ocorrencias SET apagar_autoria_em = 1 WHERE id = ?', [id]);
    await banco.mudar('UPDATE confirmacoes SET apagar_em = 1 WHERE ocorrencia_id = ?', [id]);
    await apagarVencidos();
    expect(await ler(C, id)).toMatchObject({ status: 'resolvida', autorUid: null, autorRede: null });
    for (const t of ['confirmacoes', 'denuncias']) expect(await banco.linhas(`SELECT uid FROM ${t} WHERE ocorrencia_id = ?`, [id])).toEqual([]);
  });
});

describe('suspensão de quem abusa', () => {
  it('com a rede junto, uma sessão nova não cria relatos; o vizinho ainda confirma', async () => {
    const [spam, outraSessao, longe, admin] = await Promise.all([pessoa(C), pessoa(C), pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] })]);
    const casa = '203.0.113.60';
    const { ocorrenciaId } = await spam.chamarDe<{ ocorrenciaId: string }>(casa, 'registrarOcorrencia', lixo('b4', -21.66));
    // Só o aparelho: outra sessão da mesma casa segue normal
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    await expect(spam.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.661))).rejects.toEqual(erro('sem-permissao'));
    expect(await outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.664))).toMatchObject({ resultado: 'criada' });
    // A rede também
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor', redeTambem: true });
    const bloqueio = (await banco.uma<{ rede_ate: number }>('SELECT * FROM bloqueados WHERE uid = ?', [spam.uid()]))!;
    expect(emDias(bloqueio.rede_ate)).toBe(3);
    expect(JSON.stringify(bloqueio)).not.toContain(casa);
    await expect(outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.668))).rejects.toEqual(erro('sem-permissao'));
    const deLonge = await longe.chamarDe<{ ocorrenciaId: string }>('203.0.113.61', 'registrarOcorrencia', { categoria: 'agua', bairroId: 'b4' });
    expect(await outraSessao.chamarDe(casa, 'confirmarOcorrencia', { ocorrenciaId: deLonge.ocorrenciaId, voto: 'continua' })).toMatchObject({ relatos: 2 });
    // Passou o prazo, volta a valer
    await banco.mudar('UPDATE bloqueados SET rede_ate = ? WHERE uid = ?', [Date.now() - 1000, spam.uid()]);
    expect(await outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.668))).toMatchObject({ resultado: 'criada' });
  });
  it('depois de fechado o relato, a rede dele já foi esquecida', async () => {
    const [ana, admin] = await Promise.all([pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] })]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b5' });
    await ana.votar(ocorrenciaId, 'resolvido');
    await expect(admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor', redeTambem: true })).rejects.toEqual(erro('fora-de-hora'));
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    await expect(ana.registrar({ categoria: 'agua', bairroId: 'b5' })).rejects.toEqual(erro('sem-permissao'));
  });
});
