import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diaBrasilia } from '../../shared/regras';
import type { VisitasDoDia } from '../../shared/tipos';
import { aquecer, ate, criarCidade, db, fecharTudo, pessoa } from './apoio';

const C = 'cidade-adesao';
const OUTRA = 'cidade-vizinha';
const erro = (codigo: string) => expect.objectContaining({ code: `functions/${codigo}` });
const token = (nome: string) => `aparelho-${nome}`.padEnd(30, '0');

beforeAll(() =>
  Promise.all([
    criarCidade(C),
    criarCidade(OUTRA),
    aquecer('registrarOcorrencia', 'confirmarOcorrencia', 'definirAparelhoAdmin', 'removerAdministrador', 'contarVisita'),
  ]),
);
afterAll(fecharTudo);

const avisoDe = (id: string) => ate(async () => (await db.doc(`cidades/${C}/avisos/${id}_admin`).get()).data(), (v) => v !== undefined);

describe('aviso de relato novo para a administração', () => {
  it('vai uma vez para cada aparelho ligado de quem administra a cidade', async () => {
    const [geral, daqui, deFora, morador, vizinho] = await Promise.all([
      pessoa(C, { papel: 'geral', cidades: [] }),
      pessoa(C, { papel: 'cidade', cidades: [C] }),
      pessoa(C, { papel: 'cidade', cidades: [OUTRA] }),
      pessoa(C),
      pessoa(C),
    ]);
    await geral.chamar('definirAparelhoAdmin', { token: token('geral-pc'), ligado: true });
    await daqui.chamar('definirAparelhoAdmin', { token: token('daqui-pc'), ligado: true });
    await daqui.chamar('definirAparelhoAdmin', { token: token('daqui-celular'), ligado: true });
    await deFora.chamar('definirAparelhoAdmin', { token: token('de-fora'), ligado: true });

    const r = await morador.registrar({ categoria: 'agua', bairroId: 'b0', descricao: 'Sem água desde cedo' });
    const aviso = (await avisoDe(r.ocorrenciaId))!;
    // Outros testes criam administradores gerais, mas nenhum liga aparelho
    expect(aviso).toMatchObject({ paraAdmin: true, aparelhos: 3, titulo: 'Relato novo: falta de água', caminho: `/admin/${C}?ocorrencia=${r.ocorrenciaId}` });
    expect(aviso.corpo).toMatch(/^Bairro 0, às \d{2}:\d{2}\. Sem água desde cedo$/);
    expect(JSON.stringify(aviso)).not.toContain(morador.uid);

    // Vizinho que confirma não gera outro aviso
    await vizinho.votar(r.ocorrenciaId, 'continua');
    await daqui.chamar('definirAparelhoAdmin', { token: token('daqui-pc'), ligado: false });
    await geral.chamar('removerAdministrador', { uid: daqui.uid });
    expect((await db.collection(`administradores/${daqui.uid}/aparelhos`).get()).size).toBe(0);
    const outro = await morador.registrar({ categoria: 'energia', bairroId: 'b1' });
    expect((await avisoDe(outro.ocorrenciaId))!.aparelhos).toBe(1);
    const todos = await db.collection(`cidades/${C}/avisos`).where('paraAdmin', '==', true).get();
    expect(todos.size).toBe(2);
  });

  it('morador não consegue se inscrever', async () => {
    const m = await pessoa(C);
    await expect(m.chamar('definirAparelhoAdmin', { token: token('intruso'), ligado: true })).rejects.toEqual(erro('permission-denied'));
  });
});

describe('contagem de visitas', () => {
  it('soma sem guardar nada de quem visitou', async () => {
    const m = await pessoa(C);
    const ref = db.doc(`cidades/${C}/visitas/${diaBrasilia(Date.now())}`);
    await m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: true });
    await m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: false });
    await Promise.all(Array.from({ length: 5 }, () => m.chamar('contarVisita', { primeiraDoDia: false, aparelhoNovo: false })));
    const d = (await ref.get()).data() as VisitasDoDia;
    expect(d).toEqual({ dia: diaBrasilia(Date.now()), visitas: 7, aparelhos: 2, novos: 1 });
  });

  it('recusa cidade que não existe e dado estranho', async () => {
    const m = await pessoa('nao-existe');
    await expect(m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: true })).rejects.toEqual(erro('not-found'));
    const n = await pessoa(C);
    await expect(n.chamar('contarVisita', { primeiraDoDia: 500, aparelhoNovo: true })).rejects.toEqual(erro('invalid-argument'));
  });
});
