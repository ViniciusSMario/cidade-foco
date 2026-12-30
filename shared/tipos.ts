import type { CategoriaId, Gravidade, SituacaoTerreno } from './categorias';

/** Milissegundos desde 1970, como em Date.now(). */
export type Instante = number;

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

/** Quem resolve o problema. O site só mostra o telefone: ele não avisa a companhia nem a prefeitura. */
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

/** Só o nome e a soma. Nada diz quem pediu. */
export interface PedidoBairro {
  nome: string;
  pedidos: number;
  ultimoEm: Instante;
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
  caminho: string;
  largura: number;
  altura: number;
  /** Mostra como ficou depois do conserto, e não o problema. */
  depois: boolean;
}
/** Só a administração vê. */
export interface FotoPendente extends Foto {
  /** Falso nas enviadas antes de este dado existir: aí não dá para suspender quem mandou. */
  temAutor: boolean;
}

/** O que qualquer pessoa vê. Não contém nada que identifique quem relatou. */
export interface Ocorrencia {
  cidadeId: string;
  bairroId: string;
  bairroNome: string;
  categoria: CategoriaId;
  descricao: string;
  gravidade: Gravidade | null;
  situacoes: SituacaoTerreno[];
  local: Ponto;
  /** `local` é o lugar do problema. Falso em água e energia que faltam no bairro: aí ele é só o meio do bairro. */
  noPonto: boolean;
  status: StatusOcorrencia;
  visivel: boolean;
  relatos: number;
  /** Só os votos que contam para fechar (ver contarVotos). */
  votosResolvido: number;
  fotos: Foto[];
  fotosPendentes: number;
  criadaEm: Instante;
  atualizadaEm: Instante;
  ultimoRelatoEm: Instante;
  /** Quando o sistema perguntou, pela última vez, a quem relatou se já acabou. */
  perguntadaEm: Instante | null;
  resolvidaEm: Instante | null;
}

/** O que a administração vê a mais. */
export interface OcorrenciaAdmin extends Ocorrencia {
  denuncias: number;
}
export interface Autoria {
  /** Falso depois que a ligação com quem relatou é apagada: aí não dá mais para suspender o aparelho. */
  temAutor: boolean;
  fotosPendentes: FotoPendente[];
  denuncias: { motivo: string; em: Instante }[];
}

/** O que a própria pessoa disse sobre um relato. Só ela lê. */
export interface Confirmacao {
  autor: boolean;
  relatou: boolean;
  resolvido: boolean;
  em: Instante;
}

export interface VotoResolvido {
  /** Código da rede de quem votou. Só vale dentro desta ocorrência. */
  rede: string;
  relatou: boolean;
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

export interface ResumoBairro {
  bairroNome: string;
  abertas: ContagemPorCategoria;
  relatos: ContagemPorCategoria;
  totalAbertas: number;
  totalRelatos: number;
  resolvidas: number;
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
  criadoEm: Instante;
}

/** O endereço que o navegador cria para este site mandar avisos a um aparelho. */
export interface Aparelho {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface Inscricao {
  /** Vazio = todos. */
  bairros: string[];
  categorias: CategoriaId[];
  comunicados: boolean;
  /** Receber "já voltou?" sobre o que a própria pessoa relatou. */
  perguntas: boolean;
}

/** Só somas. Nada aqui diz quem visitou. */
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

/** Tudo o que o mapa precisa, em uma resposta só. */
export interface MapaCidade {
  cidade: ComId<Cidade>;
  bairros: ComId<Bairro>[];
  contatos: ComId<Contato>[];
  resumos: ComId<ResumoBairro>[];
  abertas: ComId<Ocorrencia>[];
  comunicados: ComId<Comunicado>[];
  /** Chave pública com que o navegador liga os avisos deste site. */
  chaveAvisos: string;
}
/** O que este aparelho registrou ou confirmou na cidade. */
export interface MeusRelatos {
  relatos: { ocorrencia: ComId<Ocorrencia>; minha: Confirmacao }[];
  /** Registrados por este aparelho e tirados do ar pela moderação. */
  foraDoAr: number;
}
export interface DetalheOcorrencia {
  ocorrencia: ComId<Ocorrencia>;
  historico: ComId<EventoHistorico>[];
  /** O que esta pessoa já disse sobre o relato. */
  minha: Confirmacao | null;
}
export interface DetalheAdmin {
  ocorrencia: ComId<OcorrenciaAdmin>;
  historico: ComId<EventoHistorico>[];
  autoria: Autoria;
}
/** Quem está no painel, e o que pode ver. */
export interface EuNoPainel {
  admin: ComId<Administrador>;
  cidades: ComId<Cidade>[];
  /** Códigos dos aparelhos em que os avisos do painel estão ligados. */
  aparelhos: string[];
  chaveAvisos: string;
}

/* ---------- Entradas e respostas das ações (POST /api/...) ---------- */

export interface RegistrarEntrada {
  cidadeId: string;
  bairroId: string;
  categoria: CategoriaId;
  descricao?: string;
  gravidade?: Gravidade;
  situacoes?: SituacaoTerreno[];
  local?: Ponto;
  /** Água e energia: falta só no ponto marcado, e não no bairro. Sem isto, `local` é ignorado. */
  noPonto?: boolean;
  /** A pessoa viu o relato parecido e disse que é outro problema. */
  ehOutroProblema?: boolean;
}

export type RegistrarResposta =
  | { resultado: 'criada'; ocorrenciaId: string }
  | { resultado: 'somada'; ocorrenciaId: string; relatos: number; jaTinhaRelatado: boolean }
  | { resultado: 'parecida'; ocorrenciaId: string; distanciaM: number };

/** Uma foto por chamada, de qualquer morador, depois que o relato existe. `jpeg` vai em base64. */
export interface FotoEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  jpeg: string;
  depois?: boolean;
}
export interface FotoResposta {
  emAnalise: boolean;
}

export interface ConfirmarEntrada {
  cidadeId: string;
  ocorrenciaId: string;
  voto: 'continua' | 'resolvido';
}
/** Um relato com fotos a analisar. */
export interface FotosDoRelato {
  ocorrencia: ComId<OcorrenciaAdmin>;
  pendentes: FotoPendente[];
}
/** Enviado pelo service worker quando a pessoa toca num botão da notificação. */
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
    /** `suspender` só vale ao recusar: o aparelho que mandou a foto para de enviar. */
    | { tipo: 'foto'; caminho: string; aprovar: boolean; suspender?: boolean }
    | { tipo: 'marcarFoto'; caminho: string; depois: boolean }
    | { tipo: 'removerFoto'; caminho: string }
    /** Com `local`, água e energia do bairro passam a valer só para aquele ponto. */
    | { tipo: 'editar'; descricao: string; bairroId: string; local?: Ponto }
    | { tipo: 'bloquearAutor'; redeTambem?: boolean }
    | { tipo: 'excluir' };
}

export interface InscricaoEntrada {
  cidadeId: string;
  aparelho: Aparelho;
  bairros: string[];
  categorias: CategoriaId[];
  comunicados: boolean;
  perguntas: boolean;
}
