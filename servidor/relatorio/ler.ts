import { CATEGORIAS } from '@shared/categorias';
import { diaBrasilia } from '@shared/regras';
import { ehDia, ehPeriodo, limitesDoPeriodo, periodoDe, type Relatorio } from '@shared/relatorio';
import { STATUS_ATIVOS, type ComId, type Ocorrencia } from '@shared/tipos';
import { Erro } from '../base/erro';
import { buscarOcorrencias, publica } from '../base/ocorrencias';

/** Por lista. Bem acima do que uma cidade registra em um mês; protege o servidor de um relatório sem fim. */
const MAXIMO = 1500;

const porAssunto = (a: ComId<Ocorrencia>, b: ComId<Ocorrencia>) =>
  CATEGORIAS[a.categoria].ordem - CATEGORIAS[b.categoria].ordem || a.criadaEm - b.criadaEm;

/** Relatos fora do ar (ocultos pela moderação) não entram: podem ser falsos ou expor alguém. */
export async function lerRelatorio(cidadeId: string, consulta: URLSearchParams): Promise<Relatorio> {
  const tipo = consulta.get('tipo');
  const geradoEm = Date.now();
  const dia = consulta.get('dia') ?? diaBrasilia(geradoEm);
  if (!ehPeriodo(tipo) || !ehDia(dia)) throw new Erro('dados-invalidos', 'Escolha o período do relatório.');
  const periodo = periodoDe(tipo, dia);
  const { inicio, fim } = limitesDoPeriodo(periodo);
  const [novas, anteriores] = await Promise.all([
    buscarOcorrencias('cidade_id = ? AND visivel = 1 AND criada_em >= ? AND criada_em < ? ORDER BY criada_em DESC LIMIT ?', [cidadeId, inicio, fim, MAXIMO]),
    buscarOcorrencias(
      `cidade_id = ? AND visivel = 1 AND criada_em < ? AND (status IN (?) OR COALESCE(resolvida_em, atualizada_em) >= ?) ORDER BY criada_em DESC LIMIT ?`,
      // Período que ainda não começou não tem "vindas de antes"
      [cidadeId, Math.min(inicio, geradoEm), STATUS_ATIVOS, inicio, MAXIMO],
    ),
  ]);
  return {
    periodo,
    geradoEm,
    novas: novas.map(publica).sort(porAssunto),
    anteriores: anteriores.map(publica).sort(porAssunto),
    cortado: novas.length === MAXIMO || anteriores.length === MAXIMO,
  };
}
