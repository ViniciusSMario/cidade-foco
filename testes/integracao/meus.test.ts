import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MeusRelatos } from '../../shared/tipos';
import { CENTRO, banco, criarCidade, erro, fecharTudo, pessoa, type Pessoa } from './apoio';

const C = 'cidade-meus';
let admin: Pessoa;
let ana: Pessoa;
let beto: Pessoa;
const meus = (p: Pessoa, cidade = C) => p.ler<MeusRelatos>(`/api/cidades/${cidade}/meus`);

beforeAll(async () => {
  await Promise.all([criarCidade(C), criarCidade('cidade-meus-outra'), criarCidade('cidade-meus-desligada', { ativa: false })]);
  [admin, ana, beto] = await Promise.all([pessoa(C, { papel: 'cidade', cidades: [C] }), pessoa(C), pessoa(C)]);
});
afterAll(fecharTudo);

describe('meus relatos', () => {
  it('traz o que o aparelho registrou, confirmou ou disse que acabou, aberto ou fechado', async () => {
    const { ocorrenciaId: agua } = await ana.registrar({ categoria: 'agua', bairroId: 'b1' });
    const { ocorrenciaId: lixo } = await beto.registrar({ categoria: 'lixo', bairroId: 'b2', local: CENTRO });
    const { ocorrenciaId: energia } = await beto.registrar({ categoria: 'energia', bairroId: 'b3' });
    const { ocorrenciaId: soDoBeto } = await beto.registrar({ categoria: 'energia', bairroId: 'b4' });
    for (const [i, id] of [agua, lixo, energia].entries()) await banco.mudar('UPDATE ocorrencias SET criada_em = ? WHERE id = ?', [Date.now() - i * 60_000, id]);
    await ana.votar(lixo, 'continua');
    await ana.votar(energia, 'resolvido');
    await admin.moderar(lixo, { tipo: 'status', status: 'resolvida' });

    const r = await meus(ana);
    expect(r).toMatchObject({
      foraDoAr: 0,
      relatos: [
        { ocorrencia: { id: agua, status: 'aberta' }, minha: { autor: true, relatou: true, resolvido: false } },
        { ocorrencia: { id: lixo, status: 'resolvida' }, minha: { autor: false, relatou: true } },
        { ocorrencia: { id: energia }, minha: { autor: false, relatou: false, resolvido: true } },
      ],
    });
    expect(r.relatos).toHaveLength(3);
    expect(JSON.stringify(r)).not.toMatch(/uid|rede|denuncias/i);
    expect((await meus(beto)).relatos.map((x) => x.ocorrencia.id).sort()).toEqual([lixo, energia, soDoBeto].sort());
  });
  it('quem nunca enviou nada recebe a lista vazia, sem ganhar identificação', async () => {
    const novo = await pessoa(C);
    expect(await meus(novo)).toEqual({ relatos: [], foraDoAr: 0 });
    expect(novo.cookies.size).toBe(0);
  });
  it('conta o que saiu do ar só para quem registrou, e sem mostrar', async () => {
    const [caio, dora] = await Promise.all([pessoa(C), pessoa(C)]);
    const { ocorrenciaId } = await caio.registrar({ categoria: 'agua', bairroId: 'b9' });
    await dora.votar(ocorrenciaId, 'continua');
    await admin.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: false });
    expect(await meus(caio)).toEqual({ relatos: [], foraDoAr: 1 });
    expect(await meus(dora)).toEqual({ relatos: [], foraDoAr: 0 });
  });
  it('não mistura cidades nem abre a que está desligada', async () => {
    expect(await meus(ana, 'cidade-meus-outra')).toEqual({ relatos: [], foraDoAr: 0 });
    await expect(meus(ana, 'cidade-meus-desligada')).rejects.toEqual(erro('nao-encontrado'));
  });
});
