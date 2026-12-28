import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DIAS_PEDIDO_BAIRRO, LIMITES_USO, diaBrasilia } from '../../shared/regras';
import type { PedirBairroResposta } from '../../shared/tipos';
import { ate, banco, criarCidade, erro, fecharTudo, pessoa, type Pessoa } from './apoio';

const C = 'cidade-bairros';
const pedido = (id: string) => banco.uma<{ nome: string; pedidos: number; apagar_em: number }>('SELECT * FROM pedidos_bairro WHERE cidade_id = ? AND id = ?', [C, id]);
const pedir = (quem: Pessoa, nome: unknown) => quem.chamar<PedirBairroResposta>('pedirBairro', { nome });

beforeAll(() => criarCidade(C, {}, 3));
afterAll(fecharTudo);

describe('meu bairro não está na lista', () => {
  it('soma os pedidos do mesmo nome, sem guardar quem pediu, e avisa a administração uma vez por dia', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    expect(await pedir(ana, '  Jardim das  Acácias ')).toEqual({ resultado: 'anotado' });
    expect(await pedir(beto, 'jardim das acacias')).toEqual({ resultado: 'anotado' });
    expect(await pedir(beto, 'Fartura')).toEqual({ resultado: 'anotado' });

    const d = (await pedido('jardim-das-acacias'))!;
    expect(Object.keys(d).sort()).toEqual(['apagar_em', 'cidade_id', 'id', 'nome', 'pedidos', 'ultimo_em']);
    expect(d).toMatchObject({ nome: 'Jardim das Acácias', pedidos: 2 });
    expect(Math.round((d.apagar_em - Date.now()) / 86_400_000)).toBe(DIAS_PEDIDO_BAIRRO);

    const adm = await pessoa(C, { papel: 'cidade', cidades: [C] });
    expect(await adm.ler(`/api/painel/${C}/pedidos-bairro`)).toMatchObject([{ nome: 'Jardim das Acácias', pedidos: 2 }, { nome: 'Fartura', pedidos: 1 }]);
    const avisos = await ate(() => banco.linhas('SELECT * FROM avisos WHERE cidade_id = ?', [C]), (l) => l.length > 0);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      id: `bairros_${diaBrasilia(Date.now())}`, para_admin: 1, caminho: `/admin/${C}/bairros`, corpo: 'Jardim das Acácias não está na lista. Veja os pedidos no painel.',
    });
  });

  it('nome que já existe devolve o bairro; desligado, vira pedido', async () => {
    const m = await pessoa(C);
    await banco.mudar('INSERT INTO bairros VALUES (?)', [[C, 'vila-nova', 'Vila Nova', -21.6, -46.89, 'urbano', 1]]);
    expect(await pedir(m, 'VILA NOVA')).toEqual({ resultado: 'existe', bairroId: 'vila-nova' });
    expect(await pedido('vila-nova')).toBeUndefined();
    await banco.mudar("UPDATE bairros SET ativo = 0 WHERE cidade_id = ? AND id = 'vila-nova'", [C]);
    expect(await pedir(m, 'Vila Nova')).toEqual({ resultado: 'anotado' });
  });

  it('recusa endereço, telefone, texto longo e cidade que não existe', async () => {
    const m = await pessoa(C);
    for (const nome of ['Rua das Flores, 123', 'Fartura 19 99999-0000', '', 'x'.repeat(61), 7, null])
      await expect(pedir(m, nome)).rejects.toEqual(erro('dados-invalidos'));
    await expect(pedir(await pessoa('nao-existe'), 'Fartura')).rejects.toEqual(erro('nao-encontrado'));
  });

  it('aparelho suspenso não pede, e ninguém enche a fila', async () => {
    const [suspenso, insistente] = await Promise.all([pessoa(C), pessoa(C)]);
    await pedir(suspenso, 'Mantovani');
    await banco.mudar('INSERT INTO bloqueados (cidade_id, uid, ocorrencia_id, por, em, apagar_em) VALUES (?)', [[C, suspenso.uid(), 'x', 'x', 1, 9e15]]);
    await expect(pedir(suspenso, 'Mantovani')).rejects.toEqual(erro('sem-permissao'));
    const { porPessoaHora } = LIMITES_USO.pedirBairro;
    for (let i = 0; i < porPessoaHora; i++) await pedir(insistente, `Bairro Inventado ${'abcdefgh'[i]}`);
    await expect(pedir(insistente, 'Mais um')).rejects.toEqual(erro('muitos-envios'));
  });
});
