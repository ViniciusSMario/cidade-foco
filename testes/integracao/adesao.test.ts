import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diaBrasilia } from '../../shared/regras';
import { aparelhoFalso, ate, banco, criarCidade, erro, fecharTudo, pessoa } from './apoio';

const C = 'cidade-adesao';
const OUTRA = 'cidade-vizinha';

beforeAll(() => Promise.all([criarCidade(C), criarCidade(OUTRA)]));
afterAll(fecharTudo);

const avisoDe = async (id: string) =>
  (await ate(() => banco.linhas<{ aparelhos: number; corpo: string }>("SELECT * FROM avisos WHERE cidade_id = ? AND id = ? AND situacao <> 'enviando'", [C, `${id}_admin`]), (l) => l.length > 0))[0];

describe('aviso de relato novo para a administração', () => {
  it('vai uma vez para cada aparelho ligado de quem administra a cidade', async () => {
    const [geral, daqui, deFora, morador, vizinho] = await Promise.all([
      pessoa(C, { papel: 'geral', cidades: [] }),
      pessoa(C, { papel: 'cidade', cidades: [C] }),
      pessoa(C, { papel: 'cidade', cidades: [OUTRA] }),
      pessoa(C),
      pessoa(C),
    ]);
    const pc = aparelhoFalso('daqui-pc');
    await geral.enviar('definirAparelhoAdmin', { aparelho: aparelhoFalso('geral-pc'), ligado: true });
    const { aparelhoId } = await daqui.enviar<{ aparelhoId: string }>('definirAparelhoAdmin', { aparelho: pc, ligado: true });
    await daqui.enviar('definirAparelhoAdmin', { aparelho: aparelhoFalso('daqui-celular'), ligado: true });
    await deFora.enviar('definirAparelhoAdmin', { aparelho: aparelhoFalso('de-fora'), ligado: true });
    const eu = await daqui.ler<{ aparelhos: string[] }>('/api/painel/eu');
    expect(eu.aparelhos).toHaveLength(2);
    expect(eu.aparelhos).toContain(aparelhoId);

    const r = await morador.registrar({ categoria: 'agua', bairroId: 'b0', descricao: 'Sem água desde cedo' });
    const aviso = await avisoDe(r.ocorrenciaId);
    // Outros testes criam administradores gerais, mas nenhum liga aparelho
    expect(aviso).toMatchObject({ para_admin: 1, aparelhos: 3, titulo: 'Relato novo: falta de água', caminho: `/admin/${C}?ocorrencia=${r.ocorrenciaId}` });
    expect(aviso.corpo).toMatch(/^Bairro 0, às \d{2}:\d{2}\. Sem água desde cedo$/);
    expect(JSON.stringify(aviso)).not.toContain(morador.uid());

    // Vizinho que confirma não gera outro aviso
    await vizinho.votar(r.ocorrenciaId, 'continua');
    await daqui.enviar('definirAparelhoAdmin', { aparelho: pc, ligado: false });
    await geral.enviar('removerAdministrador', { uid: daqui.id });
    expect(await banco.linhas('SELECT id FROM aparelhos_admin WHERE admin_id = ?', [daqui.id])).toEqual([]);
    const outro = await morador.registrar({ categoria: 'energia', bairroId: 'b1' });
    expect((await avisoDe(outro.ocorrenciaId)).aparelhos).toBe(1);
    expect(await banco.linhas('SELECT id FROM avisos WHERE cidade_id = ? AND para_admin = 1', [C])).toHaveLength(2);
  });

  it('morador não consegue se inscrever', async () => {
    const m = await pessoa(C);
    await expect(m.enviar('definirAparelhoAdmin', { aparelho: aparelhoFalso('intruso'), ligado: true })).rejects.toEqual(erro('sem-sessao'));
  });
});

describe('contagem de visitas', () => {
  it('soma sem guardar nada de quem visitou', async () => {
    const m = await pessoa(C);
    await m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: true });
    await m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: false });
    await Promise.all(Array.from({ length: 5 }, () => m.chamar('contarVisita', { primeiraDoDia: false, aparelhoNovo: false })));
    const adm = await pessoa(C, { papel: 'cidade', cidades: [C] });
    const hoje = diaBrasilia(Date.now());
    expect(await adm.ler(`/api/painel/${C}/visitas?desde=${hoje}`)).toEqual([{ dia: hoje, visitas: 7, aparelhos: 2, novos: 1 }]);
    expect(await adm.ler(`/api/painel/${C}/visitas?desde=2999-01-01`)).toEqual([]);
  });

  it('recusa cidade que não existe e dado estranho', async () => {
    const m = await pessoa('nao-existe');
    await expect(m.chamar('contarVisita', { primeiraDoDia: true, aparelhoNovo: true })).rejects.toEqual(erro('nao-encontrado'));
    const n = await pessoa(C);
    await expect(n.chamar('contarVisita', { primeiraDoDia: 500, aparelhoNovo: true })).rejects.toEqual(erro('dados-invalidos'));
  });
});
