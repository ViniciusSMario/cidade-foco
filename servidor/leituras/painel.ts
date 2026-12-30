import { STATUS_ATIVOS, type Administrador, type Autoria, type ComId, type DetalheAdmin, type FotoPendente, type PedidoBairro, type VisitasDoDia } from '@shared/tipos';
import { exigirCidade, exigirGeral, lerCidade, type Admin, type LinhaCidade } from '../base/acesso';
import { banco, lista } from '../base/banco';
import { Erro } from '../base/erro';
import { buscarOcorrencia, buscarOcorrencias, paraAdmin, type Interna } from '../base/ocorrencias';
import { lerRelatorio } from '../relatorio/ler';
import { lerBairros, lerComunicados, lerContatos, lerHistorico } from './cidade';

const VISOES: Record<string, [string, unknown[]]> = {
  ativas: ['status IN (?) ORDER BY ultimo_relato_em DESC', [STATUS_ATIVOS]],
  denunciadas: ['denuncias > 0 ORDER BY denuncias DESC, atualizada_em DESC', []],
  ocultas: ['visivel = 0 ORDER BY atualizada_em DESC', []],
  resolvidas: ["status = 'resolvida' ORDER BY resolvida_em DESC", []],
  todas: ['1 = 1 ORDER BY criada_em DESC', []],
};

async function lerAutoria(o: Interna): Promise<Autoria> {
  const [fotosPendentes, denuncias] = await Promise.all([
    banco.linhas<Record<keyof FotoPendente, never>>(
      'SELECT caminho, largura, altura, depois, uid IS NOT NULL temAutor FROM fotos WHERE ocorrencia_id = ? AND aprovada = 0 ORDER BY depois, em',
      [o.id],
    ),
    banco.linhas<{ motivo: string; em: number }>('SELECT motivo, em FROM denuncias WHERE ocorrencia_id = ? ORDER BY em', [o.id]),
  ]);
  return {
    temAutor: Boolean(o.autorUid),
    fotosPendentes: fotosPendentes.map((f) => ({ ...f, depois: Boolean(f.depois), temAutor: Boolean(f.temAutor) })),
    denuncias,
  };
}

type Leitura = (cidadeId: string, consulta: URLSearchParams, admin: Admin) => Promise<unknown>;
const instante = (q: URLSearchParams) => Math.max(0, Number(q.get('desde')) || 0);

/** GET /api/painel/{cidade}/{nome}. O acesso à cidade é conferido em um lugar só, antes de todas. */
const DA_CIDADE: Record<string, Leitura> = {
  bairros: (c) => lerBairros(c, false),
  contatos: (c) => lerContatos(c),
  comunicados: (c) => lerComunicados(c, false),
  ocorrencias: async (c, q) => {
    const nome = q.get('visao') ?? '';
    const visao = Object.hasOwn(VISOES, nome) ? VISOES[nome] : null;
    if (!visao) throw new Erro('dados-invalidos', 'Lista desconhecida.');
    return (await buscarOcorrencias(`cidade_id = ? AND ${visao[0]} LIMIT 300`, [c, ...visao[1]])).map(paraAdmin);
  },
  ocorrencia: async (c, q): Promise<DetalheAdmin> => {
    const o = await buscarOcorrencia(c, q.get('id') ?? '');
    if (!o) throw new Erro('nao-encontrado', 'Ocorrência não encontrada.');
    const [autoria, historico] = await Promise.all([lerAutoria(o), lerHistorico(o.id)]);
    return { ocorrencia: paraAdmin(o), autoria, historico };
  },
  fotos: async (c) => {
    const l = await buscarOcorrencias('cidade_id = ? AND id IN (SELECT ocorrencia_id FROM fotos WHERE aprovada = 0) ORDER BY criada_em LIMIT 40', [c]);
    return Promise.all(l.map(async (o) => ({ ocorrencia: paraAdmin(o), pendentes: (await lerAutoria(o)).fotosPendentes })));
  },
  'pedidos-bairro': (c) =>
    banco.linhas<ComId<PedidoBairro>>('SELECT id, nome, pedidos, ultimo_em ultimoEm FROM pedidos_bairro WHERE cidade_id = ? ORDER BY pedidos DESC, ultimo_em DESC LIMIT 50', [c]),
  estatisticas: async (c, q) =>
    (await buscarOcorrencias('cidade_id = ? AND criada_em >= ? ORDER BY criada_em DESC LIMIT 5000', [c, instante(q)])).map(paraAdmin),
  relatorio: (cidadeId, consulta) => lerRelatorio(cidadeId, consulta.get('tipo'), consulta.get('dia') ?? ''),
  visitas: (c, q) =>
    banco.linhas<VisitasDoDia>('SELECT dia, visitas, aparelhos, novos FROM visitas WHERE cidade_id = ? AND dia >= ? ORDER BY dia', [c, (q.get('desde') ?? '').slice(0, 10)]),
  chegando: async (c, q) => (await buscarOcorrencias('cidade_id = ? AND criada_em > ? ORDER BY criada_em DESC LIMIT 5', [c, instante(q)])).map(paraAdmin),
};

export async function lerDaCidade(admin: Admin, cidadeId: string, nome: string, consulta: URLSearchParams): Promise<unknown> {
  exigirCidade(admin, cidadeId);
  const f = Object.hasOwn(DA_CIDADE, nome) ? DA_CIDADE[nome] : null;
  if (!f) throw new Erro('nao-encontrado', 'Página não encontrada.');
  return f(cidadeId, consulta, admin);
}

/** Quem é geral vê também as cidades desligadas. */
export async function cidadesDoAdmin(a: Admin) {
  if (a.papel !== 'geral' && !a.cidades.length) return [];
  return (
    a.papel === 'geral'
      ? await banco.linhas<LinhaCidade>('SELECT * FROM cidades ORDER BY nome')
      : await banco.linhas<LinhaCidade>('SELECT * FROM cidades WHERE id IN (?) AND ativa = 1 ORDER BY nome', [a.cidades])
  ).map(lerCidade);
}

export async function lerEquipe(a: Admin): Promise<ComId<Administrador>[]> {
  exigirGeral(a);
  const l = await banco.linhas<{ id: string; nome: string; email: string; papel: Admin['papel']; cidades: string; criado_em: number }>(
    'SELECT id, nome, email, papel, cidades, criado_em FROM administradores ORDER BY nome',
  );
  return l.map((x) => ({ id: x.id, nome: x.nome, email: x.email, papel: x.papel, cidades: lista(x.cidades), criadoEm: x.criado_em }));
}

export const lerAparelhosDoAdmin = async (a: Admin) =>
  (await banco.linhas<{ id: string }>('SELECT id FROM aparelhos_admin WHERE admin_id = ?', [a.id])).map((x) => x.id);
