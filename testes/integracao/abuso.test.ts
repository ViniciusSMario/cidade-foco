import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consumirLimite } from '../../functions/src/base/limite';
import { LIMITES_USO, MAX_AVISOS_HORA } from '../../shared/regras';
import { CENTRO, aquecer, ate, criarCidade, db, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-abuso';
const DIA = 86_400_000;
const erro = (codigo: string) => expect.objectContaining({ code: `functions/${codigo}` });
const lixo = (bairroId: string, lat: number) => ({ categoria: 'lixo', bairroId, local: { lat, lng: CENTRO.lng } }) as const;
const emDias = (t: { toMillis(): number }) => Math.round((t.toMillis() - Date.now()) / DIA);
const passaram = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'fulfilled').length;

beforeAll(() =>
  Promise.all([criarCidade(C), aquecer('registrarOcorrencia', 'confirmarOcorrencia', 'moderarOcorrencia')]),
);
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
    await expect(consumirLimite('registrar', 'calma', null)).rejects.toMatchObject({ code: 'resource-exhausted' });
  });

  it('uma rede não enche o mapa em um dia, mas continua relatando falta de água', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    const rede = '203.0.113.77';
    const diarios = async () => (await db.collection('limites').get()).docs.filter((d) => /^criarNoMapa_r_.*_d\d+$/.test(d.id)).map((d) => d.id);
    const antes = await diarios();
    await ana.chamarDe(rede, 'registrarOcorrencia', lixo('b0', -21.6));
    const [doDia] = (await diarios()).filter((id) => !antes.includes(id));
    await db.doc(`limites/${doDia}`).update({ n: LIMITES_USO.criarNoMapa.porRedeDia });
    await expect(beto.chamarDe(rede, 'registrarOcorrencia', lixo('b0', -21.61))).rejects.toThrow('RESOURCE_EXHAUSTED');
    expect(await beto.chamarDe(rede, 'registrarOcorrencia', { categoria: 'agua', bairroId: 'b0' })).toMatchObject({ resultado: 'criada' });
    expect(await beto.chamarDe('203.0.113.78', 'registrarOcorrencia', lixo('b0', -21.61))).toMatchObject({ resultado: 'criada' });
  });
});

describe('avisos aos moradores', () => {
  it('param no teto por hora, primeiro no bairro e depois na cidade', async () => {
    const ana = await pessoa(C);
    const total = MAX_AVISOS_HORA.cidade + 1;
    const ids: string[] = [];
    // Só este teste usa buracos: o teto é por categoria, e os relatos de lixo dos outros testes contariam aqui
    for (let i = 0; i < total; i++)
      ids.push((await ana.registrar({ ...lixo('b1', -21.62 - i * 0.004), categoria: 'buracos', gravidade: 'leve' })).ocorrenciaId);
    const avisos = await ate(
      async () => (await Promise.all(ids.map((id) => db.doc(`cidades/${C}/avisos/${id}_nova`).get()))).map((d) => d.data()),
      (l) => l.every(Boolean),
    );
    const topicos = avisos.map((a) => (a!.topicos as string[]).map((t) => (t.includes('~todos') ? 'cidade' : 'bairro')));
    expect(topicos.filter((t) => t.includes('bairro'))).toHaveLength(MAX_AVISOS_HORA.bairro);
    expect(topicos.filter((t) => t.includes('cidade'))).toHaveLength(MAX_AVISOS_HORA.cidade);
    expect(avisos.filter((a) => a!.situacao === 'acima do teto')).toHaveLength(1);
    // Outra categoria tem a própria conta: buraco falso não cala a falta de água
    const agua = await ana.registrar({ categoria: 'agua', bairroId: 'b1' });
    const aviso = await ate(async () => (await db.doc(`cidades/${C}/avisos/${agua.ocorrenciaId}_nova`).get()).data(), Boolean);
    expect(aviso!.topicos).toHaveLength(2);
  });
});

describe('relatos ocultos', () => {
  it('não atrapalham a soma dos vizinhos no relato que está no ar', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'energia', bairroId: 'b2' });
    const modelo = (await ler(C, ocorrenciaId))!;
    const lote = db.batch();
    // Os ids vêm antes do verdadeiro na ordem do banco
    for (let i = 0; i < 10; i++) lote.set(db.doc(`cidades/${C}/ocorrencias/000000000${i}`), { ...modelo, visivel: false });
    await lote.commit();
    expect(await beto.registrar({ categoria: 'energia', bairroId: 'b2' })).toMatchObject({ resultado: 'somada', ocorrenciaId });
  });
});

describe('dados de quem relata e confirma', () => {
  it('têm data para sumir: o relato, o voto e a suspensão', async () => {
    const [ana, beto, admin] = await Promise.all([pessoa(C), pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] })]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    const base = `cidades/${C}/ocorrencias/${ocorrenciaId}`;
    await beto.votar(ocorrenciaId, 'continua');
    const prazo = async (c: string) => emDias((await db.doc(c).get()).get('apagarEm') as Timestamp);
    expect(await prazo(`${base}/confirmacoes/${ana.uid}`)).toBe(180);
    expect(await prazo(`${base}/confirmacoes/${beto.uid}`)).toBe(180);
    await beto.votar(ocorrenciaId, 'resolvido');
    expect(await prazo(`${base}/confirmacoes/${beto.uid}`)).toBe(180);
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    expect(await prazo(`cidades/${C}/bloqueados/${ana.uid}`)).toBe(180);
  });
});

describe('suspensão de quem abusa', () => {
  it('com a rede junto, uma sessão nova não cria relatos; o vizinho ainda confirma', async () => {
    const [spam, outraSessao, longe, admin] = await Promise.all([
      pessoa(C), pessoa(C), pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] }),
    ]);
    const casa = '203.0.113.60';
    const { ocorrenciaId } = await spam.chamarDe<{ ocorrenciaId: string }>(casa, 'registrarOcorrencia', lixo('b4', -21.66));
    // Só o aparelho: outra sessão da mesma casa segue normal
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    await expect(spam.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.661))).rejects.toThrow('PERMISSION_DENIED');
    expect(await outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.664))).toMatchObject({ resultado: 'criada' });
    // A rede também
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor', redeTambem: true });
    const bloqueio = await db.doc(`cidades/${C}/bloqueados/${spam.uid}`).get();
    expect(emDias(bloqueio.get('redeAte') as Timestamp)).toBe(3);
    expect(JSON.stringify(bloqueio.data())).not.toContain(casa);
    await expect(outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.668))).rejects.toThrow('PERMISSION_DENIED');
    const deLonge = await longe.chamarDe<{ ocorrenciaId: string }>('203.0.113.61', 'registrarOcorrencia', { categoria: 'agua', bairroId: 'b4' });
    expect(await outraSessao.chamarDe(casa, 'confirmarOcorrencia', { ocorrenciaId: deLonge.ocorrenciaId, voto: 'continua' })).toMatchObject({ relatos: 2 });
    // Passou o prazo, volta a valer
    await bloqueio.ref.update({ redeAte: Timestamp.fromMillis(Date.now() - 1000) });
    expect(await outraSessao.chamarDe(casa, 'registrarOcorrencia', lixo('b4', -21.668))).toMatchObject({ resultado: 'criada' });
  });
  it('depois de fechado o relato, a rede dele já foi esquecida', async () => {
    const [ana, admin] = await Promise.all([pessoa(C), pessoa(C, { papel: 'cidade', cidades: [C] })]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b5' });
    await ana.votar(ocorrenciaId, 'resolvido');
    await expect(admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor', redeTambem: true })).rejects.toEqual(erro('failed-precondition'));
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    await expect(ana.registrar({ categoria: 'agua', bairroId: 'b5' })).rejects.toEqual(erro('permission-denied'));
  });
});
