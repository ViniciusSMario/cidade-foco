import { CATEGORIAS, type CategoriaId } from './categorias';
import { STATUS_ATIVOS, type Confirmacao, type Ocorrencia, type VotoResolvido } from './tipos';

/** Quantas pessoas precisam dizer "voltou / foi resolvido" para mudar o status. */
export const votosNecessarios = (relatos: number) => Math.max(2, Math.ceil(relatos * 0.3));

/**
 * Abrir várias sessões é de graça, então elas não valem como pessoas diferentes: uma rede (uma casa, um aparelho)
 * soma no máximo metade dos votos necessários. A exceção é quando todos os que relataram dizem que acabou.
 */
export function contarVotos(votos: VotoResolvido[], relatos: number): { contam: number; faltam: number } {
  const precisa = votosNecessarios(relatos);
  const porRede = new Map<string, number>();
  for (const v of votos) porRede.set(v.rede, (porRede.get(v.rede) ?? 0) + 1);
  const contam = [...porRede.values()].reduce((soma, n) => soma + Math.min(n, Math.floor(precisa / 2)), 0);
  const todosQueRelataram = votos.filter((v) => v.relatou).length >= relatos;
  return { contam, faltam: todosQueRelataram ? 0 : Math.max(0, precisa - contam) };
}

/**
 * Com denúncias de tantas redes diferentes, sai do ar até alguém da administração revisar.
 * Cresce com o número de relatos, para um grupo pequeno não esconder uma falta de água de verdade.
 */
export const denunciasParaOcultar = (relatos: number) => Math.max(3, Math.ceil(relatos * 0.5));

/* ---------- "Já voltou?": a pergunta feita a quem relatou ---------- */

const espera = (c: CategoriaId) => CATEGORIAS[c].perguntarAposH * 3_600_000;

/** Um relato (novo ou renovado) adia a pergunta: quem falou agora não precisa ser perguntado. */
export const perguntaAposRelato = (c: CategoriaId, agora: number) => agora + espera(c);

/** Sem resposta, espera o dobro a cada vez (3 h, 6 h, 12 h...), para lembrar sem insistir. */
export function perguntaSeguinte(c: CategoriaId, ultimoRelato: number, agora: number): number {
  let e = espera(c);
  while (ultimoRelato + e <= agora) e *= 2;
  return Math.max(ultimoRelato + e, agora + espera(c) / 2);
}

/** Um vizinho disse que acabou: pergunta logo aos outros, mas nunca duas vezes seguidas. */
export const perguntaAntecipada = (c: CategoriaId, ultimaPergunta: number | null, agora: number) =>
  ultimaPergunta === null ? agora : Math.max(agora, ultimaPergunta + espera(c) / 2);

/** Vale a pena perguntar a esta pessoa? Só a quem relatou, não disse que acabou e não respondeu há pouco. */
export function devePerguntar(
  minha: Pick<Confirmacao, 'relatou' | 'resolvido' | 'em'> | null | undefined,
  oc: Pick<Ocorrencia, 'categoria' | 'status' | 'perguntadaEm'>,
  agora: number,
): boolean {
  if (!minha?.relatou || minha.resolvido || !STATUS_ATIVOS.includes(oc.status)) return false;
  const falou = minha.em.toMillis();
  return (oc.perguntadaEm?.toMillis() ?? 0) > falou || agora - falou >= espera(oc.categoria);
}

/** "2026-12-28", no horário de Brasília. */
export const diaBrasilia = (ms: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

/** Reabrir o site dentro deste tempo ainda é a mesma visita. */
export const MINUTOS_MESMA_VISITA = 30;

/** Notificação de pergunta não acorda ninguém. */
export function horaDePerguntar(agora: number): boolean {
  const hora = Number(
    new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(agora),
  );
  return hora >= 8 && hora < 21;
}

/** A resposta pela notificação vale por este prazo; depois, só pelo site. */
export const DIAS_CHAVE_PERGUNTA = 7;

/** Depois de fechada a ocorrência, a ligação com quem relatou é apagada nesse prazo. A de quem confirmou, contando do voto. */
export const DIAS_GUARDAR_AUTORIA = 180;

/** Pedido de bairro que ninguém renova some do painel depois deste prazo. */
export const DIAS_PEDIDO_BAIRRO = 120;

export const MAX_FOTOS = 3;
/** O site já manda a foto em JPEG, com até LADO_FOTO de cada lado. O servidor não aceita mais que isso. */
export const LADO_FOTO = 1600;
export const MAX_BYTES_FOTO = 4 * 1024 * 1024;
/** Depois de criar o relato, a pessoa tem este tempo para as fotos chegarem. */
export const MINUTOS_JUNTAR_FOTO = 30;

interface LimiteDeUso {
  porPessoaHora: number;
  porPessoaDia: number;
  porRedeHora: number;
  porRedeDia?: number;
}
export const LIMITES_USO = {
  registrar: { porPessoaHora: 8, porPessoaDia: 20, porRedeHora: 60 },
  // Relato novo com ponto no mapa (buraco, terreno, lixo): só pela rede. Impede que uma casa encha o mapa em um dia
  criarNoMapa: { porPessoaHora: 0, porPessoaDia: 0, porRedeHora: 40, porRedeDia: 100 },
  confirmar: { porPessoaHora: 40, porPessoaDia: 120, porRedeHora: 400 },
  denunciar: { porPessoaHora: 10, porPessoaDia: 20, porRedeHora: 60 },
  inscrever: { porPessoaHora: 30, porPessoaDia: 60, porRedeHora: 300 },
  pedirBairro: { porPessoaHora: 5, porPessoaDia: 10, porRedeHora: 20, porRedeDia: 40 },
  // Quem só olha não tem sessão: aqui vale apenas o limite da rede, folgado porque o celular divide IP com muita gente
  visitar: { porPessoaHora: 0, porPessoaDia: 0, porRedeHora: 600 },
} as const satisfies Record<string, LimiteDeUso>;
export type AcaoLimitada = keyof typeof LIMITES_USO;

/** Notificações automáticas por hora em cada tópico (bairro ou cidade, por categoria), para relatos falsos não virarem alarme. */
export const MAX_AVISOS_HORA = { bairro: 3, cidade: 6 };

/** Ao suspender quem relatou, a administração pode suspender também a rede, por pouco tempo: vizinhos podem dividi-la. */
export const DIAS_REDE_SUSPENSA = 3;

/* Tópicos do Firebase Cloud Messaging */
export const topicoOcorrencia = (cidadeId: string, bairroId: string, categoria: CategoriaId) =>
  `oc_${cidadeId}_${bairroId}_${categoria}`;
export const topicoComunicados = (cidadeId: string) => `of_${cidadeId}`;
export const BAIRRO_TODOS = '~todos';

export function topicosDaInscricao(i: {
  cidadeId: string;
  bairros: string[];
  categorias: CategoriaId[];
  comunicados: boolean;
}): string[] {
  const bairros = i.bairros.length ? i.bairros : [BAIRRO_TODOS];
  const t = bairros.flatMap((b) => i.categorias.map((c) => topicoOcorrencia(i.cidadeId, b, c)));
  if (i.comunicados) t.push(topicoComunicados(i.cidadeId));
  return t;
}
