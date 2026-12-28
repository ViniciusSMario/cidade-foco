import type { CategoriaId, Gravidade, SituacaoTerreno } from './categorias';

/** Compatível com o Timestamp do SDK web e do Admin SDK. */
export interface Instante {
  toMillis(): number;
}

export interface Ponto {
  lat: number;
  lng: number;
}

export interface Limites {
  sul: number;
  oeste: number;
  norte: number;
  leste: number;
}

export interface Cidade {
  nome: string;
  uf: string;
  codigoIbge: string;
  centro: Ponto;
  zoom: number;
  limites: Limites;
  categorias: CategoriaId[];
  ativa: boolean;
  /** Fotos só aparecem para o público depois de aprovadas no painel. */
  fotosExigemAprovacao: boolean;
  /** Quantos moradores precisam relatar antes de disparar as notificações. */
  relatosParaAvisar: number;
  /** Público, na página de termos. Vazio ou ausente = a administração ainda não escolheu. */
  emailContato?: string;
}

/** cidades/{c}/contatos/{id}: quem resolve o problema. O site só mostra o telefone: ele não avisa a companhia nem a prefeitura. */
export interface Contato {
  nome: string;
  telefone: string;
  /** Horário, WhatsApp e o que mais ajudar. Pode ficar vazio. */
  sobre: string;
  /** Aparece nos relatos destas categorias. */
  categorias: CategoriaId[];
}

export interface Bairro {
  nome: string;
  centro: Ponto;
  tipo: 'urbano' | 'rural';
  ativo: boolean;
}

/** cidades/{c}/pedidosBairro/{slug do nome}: só o nome e a soma. Nada diz quem pediu. */
export interface PedidoBairro {
  nome: string;
  pedidos: number;
  ultimoEm: Instante;
  /** Pedido que ninguém renova some sozinho nesta data (TTL). */
  apagarEm: Instante;
}

export const STATUS = ['aberta', 'em_andamento', 'resolvida', 'encerrada'] as const;
export type StatusOcorrencia = (typeof STATUS)[number];
export const STATUS_ATIVOS: StatusOcorrencia[] = ['aberta', 'em_andamento'];
export const ROTULO_STATUS: Record<StatusOcorrencia, string> = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  resolvida: 'Resolvida',
  encerrada: 'Encerrada sem confirmação',
};

export type OrigemMudanca = 'moradores' | 'administracao' | 'prazo';

export interface Foto {
  /** Caminho no Storage: publico/... ou, com o relato fora do ar, ocultas/... */
  caminho: string;
  largura: number;
  altura: number;
}

/** Documento público. Não contém nada que identifique quem relatou. */
export interface Ocorrencia {
  cidadeId: string;
  bairroId: string;
  bairroNome: string;
  categoria: CategoriaId;
  descricao: string;
  gravidade: Gravidade | null;
  situacoes: SituacaoTerreno[];
  local: Ponto;
  celula: string;
  status: StatusOcorrencia;
  visivel: boolean;
  relatos: number;
  /** Só os votos que contam para fechar (ver contarVotos). */
  votosResolvido: number;
  denuncias: number;
  fotos: Foto[];
  fotosPendentes: number;
  criadaEm: Instante;
  atualizadaEm: Instante;
  ultimoRelatoEm: Instante;
  /** Quando o sistema vai perguntar (e quando perguntou) a quem relatou se já acabou. */
  perguntarEm: Instante;
  perguntadaEm: Instante | null;
  resolvidaEm: Instante | null;
}

/** ocorrencias/{id}/privado/autoria: só a administração lê. */
export interface Autoria {
  uid: string;
  /** Quantas já chegaram, aceitas ou não. */
  fotosEnviadas?: number;
  fotosPendentes: Foto[];
  denuncias: { uid: string; motivo: string; em: Instante }[];
  /** Preenchido ao fechar a ocorrência; o Firestore apaga o documento nessa data (TTL). */
  apagarEm: Instante | null;
}

/** ocorrencias/{id}/confirmacoes/{uid}: só a própria pessoa lê. */
export interface Confirmacao {
  autor: boolean;
  relatou: boolean;
  resolvido: boolean;
  em: Instante;
  /** O Firestore apaga nessa data (TTL): o id deste documento é o código do aparelho da pessoa. */
  apagarEm: Instante;
}

/** cidades/{c}/bloqueados/{uid}: quem a administração suspendeu. */
export interface Bloqueio {
  ocorrenciaId: string;
  por: string;
  em: Instante;
  /** Código da rede de quem relatou (ver codigoDaRede), quando a suspensão vale também para ela. */
  rede: string | null;
  redeAte: Instante | null;
  apagarEm: Instante;
}

export interface VotoResolvido {
  /** Código da rede de quem votou. Só vale dentro desta ocorrência. */
  rede: string;
  relatou: boolean;
}

/**
 * ocorrencias/{id}/privado/votos: só as funções leem, nem a administração. Serve para saber se os votos e as
 * denúncias vêm de lugares diferentes. É apagado quando a ocorrência fecha.
 */
export interface Votos {
  /** Rede de quem criou o relato. */
  autor?: string;
  resolvido?: Record<string, VotoResolvido>;
  denuncias?: Record<string, string>;
  /** A administração revisou as denúncias e manteve no ar: as próximas não escondem mais sozinhas. */
  mantida?: boolean;
  apagarEm: Instante;
}

export interface EventoHistorico {
  de: StatusOcorrencia | null;
  para: StatusOcorrencia;
  origem: OrigemMudanca;
  nota: string;
  em: Instante;
}

/** Um resumo gravado antes de a categoria existir não tem a chave dela: leia com `?? 0`. */
export type ContagemPorCategoria = Partial<Record<CategoriaId, number>>;

/** cidades/{c}/resumos/{bairro}: mantido só pelas Cloud Functions. */
export interface ResumoBairro {
  bairroNome: string;
  abertas: ContagemPorCategoria;
  relatos: ContagemPorCategoria;
  totalAbertas: number;
  totalRelatos: number;
  resolvidas: number;
  lidoEm: Instante;
}

export const TIPOS_ORGAO = ['concessionaria', 'prefeitura', 'outro'] as const;
export type TipoOrgao = (typeof TIPOS_ORGAO)[number];
export const ROTULO_ORGAO: Record<TipoOrgao, string> = {
  concessionaria: 'Concessionária',
  prefeitura: 'Prefeitura',
  outro: 'Órgão público',
};

export interface Comunicado {
  titulo: string;
  texto: string;
  orgaoNome: string;
  orgaoTipo: TipoOrgao;
  categoria: CategoriaId | null;
  /** Vazio = cidade inteira. */
  bairros: string[];
  link: string;
  publicado: boolean;
  inicioEm: Instante;
  fimEm: Instante | null;
  criadoPor: string;
  criadoEm: Instante;
}

export interface Inscricao {
  token: string;
  /** Vazio = todos. */
  bairros: string[];
  categorias: CategoriaId[];
  comunicados: boolean;
  /** Receber "já voltou?" sobre o que a própria pessoa relatou. */
  perguntas: boolean;
  topicos: string[];
  atualizadaEm: Instante;
}

/** perguntas/{sha256 da chave}: liga a notificação à pessoa sem expor nada. O Firestore apaga pelo prazo (TTL). */
export interface Pergunta {
  cidadeId: string;
  ocorrenciaId: string;
  uid: string;
  expiraEm: Instante;
}

/** cidades/{c}/visitas/{aaaa-mm-dd}: só somas. Nada aqui diz quem visitou. */
export interface VisitasDoDia {
  dia: string;
  /** Vezes que o site foi aberto, com intervalo mínimo entre uma e outra no mesmo aparelho. */
  visitas: number;
  /** Aparelhos diferentes no dia. */
  aparelhos: number;
  /** Aparelhos que abriram o site pela primeira vez. */
  novos: number;
}

export interface VisitaEntrada {
  cidadeId: string;
  primeiraDoDia: boolean;
  aparelhoNovo: boolean;
}

/** administradores/{uid}/aparelhos/{id}: onde a pessoa recebe os avisos de relato novo. */
export interface AparelhoAdmin {
  token: string;
  em: Instante;
}

export type Papel = 'geral' | 'cidade';

export interface Administrador {
  nome: string;
  email: string;
  papel: Papel;
  cidades: string[];
  criadoEm: Instante;
}

/** Só a estrutura: nada no MVP lê ou exibe patrocinadores. */
export interface Patrocinador {
  nome: string;
  categoriaId: string;
  bairros: string[];
  logoCaminho: string;
  link: string;
  ativo: boolean;
  inicioEm: Instante;
  fimEm: Instante | null;
}

export type ComId<T> = T & { id: string };

/* ---------- Entradas e respostas das funções chamáveis ---------- */

export interface RegistrarEntrada {
  cidadeId: string;
  bairroId: string;
  categoria: CategoriaId;
  descricao?: string;
  gravidade?: Gravidade;
  situacoes?: SituacaoTerreno[];
  local?: Ponto;
  /** A pessoa viu o relato parecido e disse que é outro problema. */
  ehOutroProblema?: boolean;
}

export type RegistrarResposta =
  | { resultado: 'criada'; ocorrenciaId: string }
  | { resultado: 'somada'; ocorrenciaId: string; relatos: number; jaTinhaRelatado: boolean }
  | { resultado: 'parecida'; ocorrenciaId: string; distanciaM: number };

/** Uma foto por chamada, depois que o relato existe. `jpeg` vai em base64. */
export interface FotoEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  jpeg: string;
}
export interface FotoResposta {
  emAnalise: boolean;
}

export interface ConfirmarEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  voto: 'continua' | 'resolvido';
}
/** POST /responder, enviado pelo service worker quando a pessoa toca num botão da notificação. */
export interface ResponderEntrada {
  chave: string;
  voto: ConfirmarEntrada['voto'];
}
export interface ConfirmarResposta {
  relatos: number;
  votosResolvido: number;
  status: StatusOcorrencia;
  faltam: number;
}

export interface PedirBairroEntrada {
  cidadeId: string;
  nome: string;
}
export type PedirBairroResposta = { resultado: 'anotado' } | { resultado: 'existe'; bairroId: string };

export interface DenunciarEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  motivo: string;
}

export interface ModerarEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  acao:
    | { tipo: 'status'; status: StatusOcorrencia; nota?: string }
    | { tipo: 'visibilidade'; visivel: boolean }
    | { tipo: 'foto'; caminho: string; aprovar: boolean }
    | { tipo: 'removerFoto'; caminho: string }
    | { tipo: 'editar'; descricao: string; bairroId: string }
    | { tipo: 'bloquearAutor'; redeTambem?: boolean }
    | { tipo: 'excluir' };
}

export interface InscricaoEntrada {
  cidadeId: string;
  token: string;
  bairros: string[];
  categorias: CategoriaId[];
  comunicados: boolean;
  perguntas: boolean;
}
