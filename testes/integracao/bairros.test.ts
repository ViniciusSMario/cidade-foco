import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DIAS_PEDIDO_BAIRRO, LIMITES_USO, diaBrasilia } from '../../shared/regras';
import type { PedidoBairro, PedirBairroResposta } from '../../shared/tipos';
import { aquecer, criarCidade, db, fecharTudo, pessoa } from './apoio';

const C = 'cidade-bairros';
const erro = (codigo: string) => expect.objectContaining({ code: `functions/${codigo}` });
const pedidos = () => db.collection(`cidades/${C}/pedidosBairro`);
const pedir = async (quem: Awaited<ReturnType<typeof pessoa>>, nome: unknown) => quem.chamar<PedirBairroResposta>('pedirBairro', { nome });

beforeAll(() => Promise.all([criarCidade(C, {}, 3), aquecer('pedirBairro')]));
afterAll(fecharTudo);

describe('meu bairro não está na lista', () => {
  it('soma os pedidos do mesmo nome, sem guardar quem pediu, e avisa a administração uma vez por dia', async () => {
    const [ana, beto] = await Promise.all([pessoa(C), pessoa(C)]);
    expect(await pedir(ana, '  Jardim das  Acácias ')).toEqual({ resultado: 'anotado' });
    expect(await pedir(beto, 'jardim das acacias')).toEqual({ resultado: 'anotado' });
    expect(await pedir(beto, 'Fartura')).toEqual({ resultado: 'anotado' });

    const d = (await pedidos().doc('jardim-das-acacias').get()).data() as PedidoBairro;
    expect(Object.keys(d).sort()).toEqual(['apagarEm', 'nome', 'pedidos', 'ultimoEm']);
    expect(d).toMatchObject({ nome: 'Jardim das Acácias', pedidos: 2 });
    const dias = (d.apagarEm.toMillis() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(DIAS_PEDIDO_BAIRRO - 1);
    expect(dias).toBeLessThanOrEqual(DIAS_PEDIDO_BAIRRO);
    expect((await pedidos().get()).size).toBe(2);

    const avisos = await db.collection(`cidades/${C}/avisos`).get();
    expect(avisos.docs.map((a) => a.id)).toEqual([`bairros_${diaBrasilia(Date.now())}`]);
    expect(avisos.docs[0].data()).toMatchObject({ paraAdmin: true, caminho: `/admin/${C}/bairros`, corpo: 'Jardim das Acácias não está na lista. Veja os pedidos no painel.' });
  });

  it('nome que já existe devolve o bairro; desligado, vira pedido', async () => {
    const m = await pessoa(C);
    await db.doc(`cidades/${C}/bairros/vila-nova`).set({ nome: 'Vila Nova', centro: { lat: -21.6, lng: -46.89 }, tipo: 'urbano', ativo: true });
    expect(await pedir(m, 'VILA NOVA')).toEqual({ resultado: 'existe', bairroId: 'vila-nova' });
    expect((await pedidos().doc('vila-nova').get()).exists).toBe(false);
    await db.doc(`cidades/${C}/bairros/vila-nova`).update({ ativo: false });
    expect(await pedir(m, 'Vila Nova')).toEqual({ resultado: 'anotado' });
  });

  it('recusa endereço, telefone, texto longo e cidade que não existe', async () => {
    const m = await pessoa(C);
    for (const nome of ['Rua das Flores, 123', 'Fartura 19 99999-0000', '', 'x'.repeat(61), 7, null])
      await expect(pedir(m, nome)).rejects.toEqual(erro('invalid-argument'));
    await expect(pedir(await pessoa('nao-existe'), 'Fartura')).rejects.toEqual(erro('not-found'));
  });

  it('aparelho suspenso não pede, e ninguém enche a fila', async () => {
    const [suspenso, insistente] = await Promise.all([pessoa(C), pessoa(C)]);
    await db.doc(`cidades/${C}/bloqueados/${suspenso.uid}`).set({ ocorrenciaId: 'x' });
    await expect(pedir(suspenso, 'Mantovani')).rejects.toEqual(erro('permission-denied'));
    const { porPessoaHora } = LIMITES_USO.pedirBairro;
    for (let i = 0; i < porPessoaHora; i++) await pedir(insistente, `Bairro Inventado ${'abcdefgh'[i]}`);
    await expect(pedir(insistente, 'Mais um')).rejects.toEqual(erro('resource-exhausted'));
  });
});
