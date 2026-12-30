import type { CategoriaId } from './categorias';
import { diaBrasilia } from './regras';
import { STATUS_ATIVOS, type ComId, type Instante, type Ocorrencia } from './tipos';

export const PERIODOS = { semana: 'Semanal', quinzena: 'Quinzenal', mes: 'Mensal' } as const;
export type TipoPeriodo = keyof typeof PERIODOS;
export const ehPeriodo = (v: unknown): v is TipoPeriodo => typeof v === 'string' && Object.hasOwn(PERIODOS, v);

/** Dias inteiros, no horário de Brasília, no formato "2026-12-28". Os dois entram na conta. */
export interface Periodo {
  tipo: TipoPeriodo;
  de: string;
  ate: string;
}

const DIA_MS = 86_400_000;
const somarDias = (dia: string, n: number) => new Date(Date.parse(dia) + n * DIA_MS).toISOString().slice(0, 10);
const ultimoDoMes = (dia: string) => {
  const [ano, mes] = dia.split('-').map(Number);
  return new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
};
export const ehDia = (v: string) => /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && somarDias(v, 0) === v;

/** O período que contém o dia. Semana de segunda a domingo; quinzena do dia 1 ao 15 e do 16 ao fim do mês. */
export function periodoDe(tipo: TipoPeriodo, dia: string): Periodo {
  if (tipo === 'semana') {
    const de = somarDias(dia, -((new Date(Date.parse(dia)).getUTCDay() + 6) % 7));
    return { tipo, de, ate: somarDias(de, 6) };
  }
  const mes = dia.slice(0, 8);
  if (tipo === 'mes') return { tipo, de: `${mes}01`, ate: ultimoDoMes(dia) };
  return dia.slice(8) <= '15' ? { tipo, de: `${mes}01`, ate: `${mes}15` } : { tipo, de: `${mes}16`, ate: ultimoDoMes(dia) };
}
export const periodoAnterior = (p: Periodo) => periodoDe(p.tipo, somarDias(p.de, -1));
export const periodoSeguinte = (p: Periodo) => periodoDe(p.tipo, somarDias(p.ate, 1));

/** Meia-noite de Brasília. O Brasil está sem horário de verão desde 2019; se ele voltar, a conta se ajusta. */
export function inicioDoDia(dia: string): Instante {
  const t = Date.parse(`${dia}T00:00:00-03:00`);
  return diaBrasilia(t - 1) === dia ? t - 3_600_000 : t;
}
/** Do começo do primeiro dia até o começo do dia seguinte ao último, que já fica de fora. */
export const limitesDoPeriodo = (p: Periodo) => ({ inicio: inicioDoDia(p.de), fim: inicioDoDia(somarDias(p.ate, 1)) });

const formatar = (dia: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...o }).format(Date.parse(dia));
/** "1º a 15 de dezembro de 2026", "28 de dezembro de 2026 a 3 de janeiro de 2027", "dezembro de 2026". */
export function nomeDoPeriodo({ tipo, de, ate }: Periodo): string {
  const mesAno = (d: string) => formatar(d, { month: 'long', year: 'numeric' });
  if (tipo === 'mes') return mesAno(de);
  const n = (d: string) => (d.endsWith('-01') ? '1º' : String(Number(d.slice(8))));
  if (de.slice(0, 7) === ate.slice(0, 7)) return `${n(de)} a ${n(ate)} de ${mesAno(ate)}`;
  const inicio = de.slice(0, 4) === ate.slice(0, 4) ? formatar(de, { month: 'long' }) : mesAno(de);
  return `${n(de)} de ${inicio} a ${n(ate)} de ${mesAno(ate)}`;
}

/** O que o painel mostra e o que vai para o PDF e a planilha. A situação de cada uma é a da hora em que ele foi feito. */
export interface Relatorio {
  periodo: Periodo;
  geradoEm: Instante;
  /** Registradas no período, resolvidas ou não. */
  novas: ComId<Ocorrencia>[];
  /** Registradas antes e ainda abertas quando o período começou. */
  anteriores: ComId<Ocorrencia>[];
  /** Havia mais do que o relatório comporta. */
  cortado: boolean;
}

export interface Conta {
  total: number;
  resolvidas: number;
  abertas: number;
  /** Ninguém confirmou por muito tempo: não se sabe se acabou. */
  encerradas: number;
}
export function contar(itens: Pick<Ocorrencia, 'status'>[]): Conta {
  const n = (f: (o: Pick<Ocorrencia, 'status'>) => boolean) => itens.filter(f).length;
  return {
    total: itens.length,
    resolvidas: n((o) => o.status === 'resolvida'),
    abertas: n((o) => STATUS_ATIVOS.includes(o.status)),
    encerradas: n((o) => o.status === 'encerrada'),
  };
}

export const contarPorCategoria = (itens: Ocorrencia[], categorias: CategoriaId[]) =>
  categorias.map((categoria) => ({ categoria, ...contar(itens.filter((o) => o.categoria === categoria)) }));

export function contarPorBairro(itens: Ocorrencia[]) {
  const m = new Map<string, Ocorrencia[]>();
  for (const o of itens) m.set(o.bairroId, [...(m.get(o.bairroId) ?? []), o]);
  return [...m.values()]
    .map((l) => ({ bairro: l[0].bairroNome, ...contar(l) }))
    .sort((a, b) => b.total - a.total || a.bairro.localeCompare(b.bairro, 'pt-BR'));
}

/** Os números da imagem para as redes. Só contas: nada aponta para um relato. */
export interface Balanco {
  registrados: number;
  /** Dentro do período, mesmo os registrados antes. */
  resolvidos: number;
  /** Até a hora em que o relatório foi feito. */
  abertos: number;
  /** De todos os que existiram no período, novos ou vindos de antes. */
  categorias: { categoria: CategoriaId; total: number }[];
  bairros: { bairro: string; total: number }[];
}
export function resumirBalanco(r: Relatorio, categorias: CategoriaId[]): Balanco {
  const { inicio, fim } = limitesDoPeriodo(r.periodo);
  const todos = [...r.novas, ...r.anteriores];
  return {
    registrados: r.novas.length,
    resolvidos: todos.filter((o) => o.status === 'resolvida' && o.resolvidaEm !== null && o.resolvidaEm >= inicio && o.resolvidaEm < fim).length,
    abertos: contar(todos).abertas,
    categorias: contarPorCategoria(todos, categorias).flatMap(({ categoria, total }) => (total ? [{ categoria, total }] : [])),
    bairros: contarPorBairro(todos).map(({ bairro, total }) => ({ bairro, total })),
  };
}
export const FORMATOS = { feed: { nome: 'Feed', altura: 1350 }, story: { nome: 'Stories e status', altura: 1920 } } as const;
export type Formato = keyof typeof FORMATOS;
export const nomeDaImagem = (cidadeId: string, p: Periodo, f: Formato) => `balanco-${cidadeId}-${p.de}-a-${p.ate}-${f}.png`;

/** Quando saiu do mapa. null = continua aberta. */
export const fechadaEm = (o: Ocorrencia): Instante | null => (STATUS_ATIVOS.includes(o.status) ? null : (o.resolvidaEm ?? o.atualizadaEm));
/** Dias completos entre o registro e o fechamento, ou até agora. */
export const diasAberta = (o: Ocorrencia, agora: Instante) => Math.max(0, Math.floor(((fechadaEm(o) ?? agora) - o.criadaEm) / DIA_MS));

export const linkDoMapa = (o: Ocorrencia) => `https://www.google.com/maps?q=${o.local.lat},${o.local.lng}`;
/** O que o painel baixa de um período. */
export const ARQUIVOS = ['pdf', 'pdf-sem-fotos', 'planilha', 'feed', 'story'] as const;
export type Arquivo = (typeof ARQUIVOS)[number];
export const ehArquivo = (v: string): v is Arquivo => (ARQUIVOS as readonly string[]).includes(v);
/** Tudo no caminho, sem "?" e sem terminação: no site, o pedido de um ".png" chega ao servidor sem o que vem depois do "?". */
export const caminhoDoArquivo = (cidadeId: string, p: Periodo, qual: Arquivo) => `/api/painel/${cidadeId}/arquivos/${p.tipo}/${p.de}/${qual}`;
export const nomeDoArquivo = (cidadeId: string, p: Periodo, final: 'pdf' | 'xlsx') => `relatorio-${cidadeId}-${p.de}-a-${p.ate}.${final}`;

const fDia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
const fDiaHora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const noDia = (ms: Instante) => fDia.format(ms);
export const noDiaHora = (ms: Instante) => fDiaHora.format(ms).replace(',', ' às');

/** "Em aberto há 3 dias", "Resolvida em 29/12/2026". */
export function situacao(o: Ocorrencia, agora: Instante): string {
  if (o.status === 'resolvida') return `Resolvida em ${noDia(fechadaEm(o)!)}`;
  if (o.status === 'encerrada') return `Sem confirmação desde ${noDia(fechadaEm(o)!)}`;
  const dias = diasAberta(o, agora);
  return `${o.status === 'em_andamento' ? 'Em andamento' : 'Em aberto'} há ${dias < 1 ? 'menos de 1 dia' : dias === 1 ? '1 dia' : `${dias} dias`}`;
}
