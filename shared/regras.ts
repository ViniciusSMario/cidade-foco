import { definicao } from './categorias';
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

type Tipo = Pick<Ocorrencia, 'categoria' | 'noPonto'>;
const espera = (o: Tipo) => definicao(o).perguntarAposH * 3_600_000;

/** Um relato (novo ou renovado) adia a pergunta: quem falou agora não precisa ser perguntado. */
export const perguntaAposRelato = (o: Tipo, agora: number) => agora + espera(o);

/** Sem resposta, espera o dobro a cada vez (3 h, 6 h, 12 h...), para lembrar sem insistir. */
export function perguntaSeguinte(o: Tipo, ultimoRelato: number, agora: number): number {
  let e = espera(o);
  while (ultimoRelato + e <= agora) e *= 2;
  return Math.max(ultimoRelato + e, agora + espera(o) / 2);
}

/** Um vizinho disse que acabou: pergunta logo aos outros, mas nunca duas vezes seguidas. */
export const perguntaAntecipada = (o: Tipo, ultimaPergunta: number | null, agora: number) =>
  ultimaPergunta === null ? agora : Math.max(agora, ultimaPergunta + espera(o) / 2);

/** Vale a pena perguntar a esta pessoa? Só a quem relatou, não disse que acabou e não respondeu há pouco. */
export function devePerguntar(
  minha: Pick<Confirmacao, 'relatou' | 'resolvido' | 'em'> | null | undefined,
  oc: Tipo & Pick<Ocorrencia, 'status' | 'perguntadaEm'>,
  agora: number,
): boolean {
  if (!minha?.relatou || minha.resolvido || !STATUS_ATIVOS.includes(oc.status)) return false;
  const falou = minha.em;
  return (oc.perguntadaEm ?? 0) > falou || agora - falou >= espera(oc);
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

/** Por vez: ao criar o relato, ou depois. */
export const MAX_FOTOS = 3;
/** No relato inteiro, contando as que esperam análise. Separadas, para as do problema não tomarem o lugar das do conserto. */
export const MAX_FOTOS_RELATO = { antes: 6, depois: 4 };
/** Resolvido o problema, ainda dá para mostrar como ficou durante este tempo. */
export const DIAS_FOTO_DEPOIS = 30;
/** Que fotos o relato ainda aceita. A falta de água no bairro inteiro não tem "como ficou" para mostrar. */
export function fotosAceitas(o: Tipo & Pick<Ocorrencia, 'status' | 'resolvidaEm'>, agora: number): { antes: boolean; depois: boolean } {
  const aberto = STATUS_ATIVOS.includes(o.status);
  const resolvidoHaPouco = o.status === 'resolvida' && agora - (o.resolvidaEm ?? 0) < DIAS_FOTO_DEPOIS * 86_400_000;
  return { antes: aberto, depois: definicao(o).modo === 'local' && (aberto || resolvidoHaPouco) };
}
/** O site já manda a foto em JPEG, com até LADO_FOTO de cada lado. O servidor não aceita mais que isso. */
export const LADO_FOTO = 1600;
/** Cópia leve, para a galeria e o painel. A inteira só carrega quando alguém abre a foto. */
export const LADO_FOTO_PEQUENA = 900;
export const MAX_BYTES_FOTO = 4 * 1024 * 1024;

export const MIN_SENHA = 10;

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
  enviarFoto: { porPessoaHora: 24, porPessoaDia: 60, porRedeHora: 120 },
  confirmar: { porPessoaHora: 40, porPessoaDia: 120, porRedeHora: 400 },
  denunciar: { porPessoaHora: 10, porPessoaDia: 20, porRedeHora: 60 },
  inscrever: { porPessoaHora: 30, porPessoaDia: 60, porRedeHora: 300 },
  pedirBairro: { porPessoaHora: 5, porPessoaDia: 10, porRedeHora: 20, porRedeDia: 40 },
  // Aqui a "pessoa" é o e-mail digitado: segura quem tenta adivinhar a senha de alguém
  entrar: { porPessoaHora: 10, porPessoaDia: 40, porRedeHora: 30 },
  // Quem só olha não tem sessão: aqui vale apenas o limite da rede, folgado porque o celular divide IP com muita gente
  visitar: { porPessoaHora: 0, porPessoaDia: 0, porRedeHora: 600 },
} as const satisfies Record<string, LimiteDeUso>;
export type AcaoLimitada = keyof typeof LIMITES_USO;

/** Notificações automáticas por hora e por categoria, a quem segue o bairro e a quem segue a cidade inteira, para relatos falsos não virarem alarme. */
export const MAX_AVISOS_HORA = { bairro: 3, cidade: 6 };

/** Ao suspender quem relatou, a administração pode suspender também a rede, por pouco tempo: vizinhos podem dividi-la. */
export const DIAS_REDE_SUSPENSA = 3;
