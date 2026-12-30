import { CATEGORIAS, definicao } from './categorias';
import type { Ocorrencia, StatusOcorrencia } from './tipos';

export const MAX_DESCRICAO = 400;

const OCULTO = '[removido]';

/* Peças do filtro. Sem lookbehind: iPhones com iOS anterior ao 16.4 não abrem o site se houver um. */
const VIA = 'rua|r\\.|avenida|av\\.?|travessa|trav\\.|alameda|al\\.|praça|pça\\.?|estrada|rodovia|rod\\.|viela|beco|largo';
const PALAVRA = `(?!(?:${VIA})(?![\\p{L}]))\\p{L}+\\.?`;
/** "das Flores", "Dr. Silva", "9 de Julho", "13". O número que abre o nome faz parte dele. */
const NOME = `(?:\\d{1,3}[ºª°]?(?:\\s+de\\s+\\p{L}+)?|${PALAVRA})(?:,?[^\\S\\n]+${PALAVRA}){0,7}`;
const UNIDADE =
  '(?:h|hs|hrs|horas?|min|minutos?|dias?|semanas?|m[eê]s|meses|anos?|vezes|vez|m|cm|km|metros?|quil[oô]metros?|quadras?|quarteir(?:ão|ões)|buracos?|postes?|casas?|pessoas?|fam[ií]lias|moradores|terrenos?|lotes?|sacos?|árvores?|carros?|%)(?![\\p{L}\\d])';
const NAO_E_CASA = `(?!\\d+\\s*(?:${UNIDADE}|[:/]\\d))`;
const NUMERO = `${NAO_E_CASA}\\d{1,5}(?!\\d)(?:(?:-?[a-z]|[^\\S\\n]-?[^\\S\\n]?[b-df-np-z])(?![\\p{L}\\d]))?`;
const NUMEROS = `${NUMERO}(?:\\s*(?:,|/|-|e|ou)\\s*(?:n[º°o.]*\\s*)?${NUMERO})*`;

const ENDERECO = new RegExp(`((?:^|[^\\p{L}\\d])(?:${VIA})(?![\\p{L}])[^\\S\\n]*)(${NOME})((?:[^\\S\\n]*,[^\\S\\n]*|[^\\S\\n]+(?:[–-][^\\S\\n]+)?)(?:n[º°o.]{0,2}[^\\S\\n]*)?)(${NUMEROS})`, 'giu');
/** "no 123 da Rua das Flores" */
const NUMERO_ANTES = new RegExp(`(^|[^\\p{L}\\d,./-])(${NUMERO})(\\s+(?:da|na)\\s+(?:${VIA})(?![\\p{L}]))`, 'giu');
const COMPLEMENTO = /(^|[^\p{L}\d])((?:casa|apto?|apartamento|bloco|lote|quadra)\.?\s*(?:n[º°o.]*\s*)?)\d+[a-z]?(?![\p{L}\d])/giu;
const NUMERO_DITO = /(^|[^\p{L}\d])((?:n[º°]|n\.|número|numero|num\.?)\s*)\d+[a-z]?(?![\p{L}\d])/giu;

/** Palavras que, antes do número, mostram que ele não é de casa: "desde 2023", "há 3", "poste 45". */
const ANTES_DE_OUTRA_COISA = /(?:^|\s)(?:desde|em|há|ha|às|as|dia|uns|umas|quase|mais|menos|cerca|de|até|poste|km|linha|cep|protocolo|ano)$/iu;
/** Depois de uma vírgula a frase costuma mudar de assunto. Só segue sendo endereço com uma destas. */
const AINDA_ENDERECO = /(?:^|\s)(?:ao|do|da|à|no|na|número|numero|altura|casa|frente|n[º°o.]{0,2})$/iu;

function tirarEndereco(tudo: string, via: string, nome: string, meio: string): string {
  if (ANTES_DE_OUTRA_COISA.test(nome) || (nome.includes(',') && !AINDA_ENDERECO.test(nome))) return tudo;
  return `${via}${nome}${meio}${OCULTO}`;
}

/**
 * Tira dados pessoais do texto antes de ele ficar público.
 * Roda no servidor; o site também usa para avisar a pessoa antes de enviar.
 */
export function limparDescricao(bruto: string, opcoes: { ocultarNumeroDaCasa: boolean }): string {
  let t = bruto
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  t = t
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, OCULTO)
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, OCULTO)
    // Do maior para o menor: CNPJ, CPF, RG, celular com DDD, fixo com DDD, celular, fixo
    .replace(/(^|\D)\d{2}[ .]?\d{3}[ .]?\d{3}[ /]?\d{4}[ .-]?\d{2}(?!\d)/g, `$1${OCULTO}`)
    .replace(/(^|\D)\d{3}[ .]?\d{3}[ .]?\d{3}[ .-]?\d{2}(?!\d)/g, `$1${OCULTO}`)
    .replace(/(^|\D)\d{1,2}\.\d{3}\.\d{3}-?[\dx](?![\p{L}\d])/giu, `$1${OCULTO}`)
    .replace(/(^|[^\d+(])(?:\+?55[ .-]{0,2})?\(?[1-9][1-9]\)?[ .-]{0,2}(?:9[ .-]?\d|[2-9])\d{3}[ .-]?\d{4}(?!\d)/g, `$1${OCULTO}`)
    .replace(/(^|\D)9[ .-]?\d{4}[ .-]?\d{4}(?!\d)/g, `$1${OCULTO}`)
    .replace(/(^|\D)(?:\d{4}-\d{4}|[3-5]\d{3}[ .]?\d{4})(?!\d)/g, `$1${OCULTO}`);

  if (opcoes.ocultarNumeroDaCasa)
    t = t
      .replace(ENDERECO, tirarEndereco)
      .replace(NUMERO_ANTES, `$1${OCULTO}$3`)
      .replace(COMPLEMENTO, `$1$2${OCULTO}`)
      .replace(NUMERO_DITO, `$1$2${OCULTO}`);
  return t.slice(0, MAX_DESCRICAO).trim();
}

export const MAX_NOME_BAIRRO = 60;

/** Nome de bairro escrito por um morador. Vazio = não serve: curto demais, sem letras ou com endereço ou telefone junto. */
export function limparNomeBairro(bruto: string): string {
  const t = limparDescricao(bruto, { ocultarNumeroDaCasa: true }).replace(/\s+/g, ' ').slice(0, MAX_NOME_BAIRRO).trim();
  return t.includes(OCULTO) || !/\p{L}{2}/u.test(t) || gerarSlug(t).length < 3 ? '' : t;
}

/** Só os caracteres comuns: o e-mail vira um link, e um "?" no meio mudaria o que o link faz. As regras do banco usam o mesmo. */
export const emailValido = (e: string) => e.length <= 120 && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e);

/** Endereço que faz o celular ligar. null = não parece telefone brasileiro (falta o DDD, sobra número). */
export function linkTelefone(telefone: string): string | null {
  const n = telefone.replace(/\D/g, '');
  // 193, 10315, 4003-0000 e 0800 são discados como estão
  if (/^(?:1\d{2,4}|[34]00\d{5}|0[38]00\d{6,7})$/.test(n)) return `tel:${n}`;
  return /^[1-9][1-9]\d{8,9}$/.test(n) ? `tel:+55${n}` : null;
}

export const tituloOcorrencia = (o: Pick<Ocorrencia, 'categoria' | 'noPonto'>): string => definicao(o).problema;

export const horaBrasilia = (ms: number): string =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(ms);

export const plural = (n: number, um: string, varios: string) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

export const frasePessoas = (n: number) => plural(n, 'morador relatou', 'moradores relataram');

export function rotuloStatus(o: Pick<Ocorrencia, 'categoria' | 'status'>): string {
  const nomes: Record<StatusOcorrencia, string> = {
    aberta: 'Aberta',
    em_andamento: 'Em andamento',
    resolvida: CATEGORIAS[o.categoria].rotuloResolvida,
    encerrada: 'Encerrada sem confirmação',
  };
  return nomes[o.status];
}

/** Endereço da cópia leve de uma foto. */
export const caminhoPequena = (caminho: string) => caminho.replace(/\.(webp|jpg)$/, '-p.$1');

export const gerarSlug = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
