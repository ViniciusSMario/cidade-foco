import { useCallback, useSyncExternalStore } from 'react';
import { Recusa, SemConexao, pedir } from './pedir';

/**
 * O que veio do servidor, guardado na memória da página e renovado de tempos em tempos enquanto alguém estiver vendo.
 * Duas telas que pedem a mesma coisa dividem a mesma busca.
 */
export interface Busca<T> {
  /** null = ainda não chegou, ou não existe (ou a pessoa não pode ver). */
  dados: T | null;
  carregando: boolean;
  erro: Error | null;
  /** Sem internet e sem nada guardado: segue tentando. */
  semConexao: boolean;
}
interface Entrada {
  estado: Busca<unknown>;
  texto: string | null;
  ouvintes: Set<() => void>;
  /** Milissegundos entre uma renovação e outra. 0 = só quando a tela abre ou algo muda. */
  cada: number;
  buscadaEm: number;
  vez: number;
  relogio?: ReturnType<typeof setTimeout>;
}

const ESPERANDO: Busca<unknown> = { dados: null, carregando: true, erro: null, semConexao: false };
const DESLIGADA: Busca<unknown> = { ...ESPERANDO, carregando: false };
export const EU = '/api/painel/eu';

const entradas = new Map<string, Entrada>();
const visivel = () => document.visibilityState === 'visible';

function mudar(e: Entrada, estado: Busca<unknown>): void {
  e.estado = estado;
  e.ouvintes.forEach((f) => f());
}

async function buscar(caminho: string, e: Entrada): Promise<void> {
  clearTimeout(e.relogio);
  // Uma busca nova vale mais que a anterior, que pode ter saído antes da última mudança
  const vez = ++e.vez;
  e.buscadaEm = Date.now();
  let falhou = false;
  try {
    const texto = await pedir(caminho, {}, 20);
    if (vez !== e.vez) return;
    // Igual ao que já estava na tela: nada é redesenhado
    if (texto !== e.texto || e.estado.erro) {
      e.texto = texto;
      mudar(e, { dados: JSON.parse(texto) as unknown, carregando: false, erro: null, semConexao: false });
    }
  } catch (x) {
    if (vez !== e.vez) return;
    const erro = x as Error;
    if (erro instanceof Recusa && erro.codigo === 'nao-encontrado') {
      e.texto = null;
      mudar(e, { ...DESLIGADA });
    } else if (erro instanceof Recusa && erro.codigo === 'sem-sessao') void renovar(EU); // a sessão do painel acabou
    else {
      falhou = true;
      const semConexao = erro instanceof SemConexao;
      // O que já estava na tela continua lá
      if (e.texto === null) mudar(e, { dados: null, carregando: semConexao, erro: semConexao ? null : erro, semConexao });
    }
  }
  agendar(caminho, e, falhou && e.texto === null ? 5000 : e.cada);
}

function agendar(caminho: string, e: Entrada, ms: number): void {
  clearTimeout(e.relogio);
  if (!ms || !e.ouvintes.size) return;
  e.relogio = setTimeout(() => {
    // Aba escondida não gasta internet: a busca volta quando ela aparecer
    if (visivel()) void buscar(caminho, e);
  }, ms);
}

/** Busca de novo já. */
export async function renovar(caminho: string): Promise<void> {
  const e = entradas.get(caminho);
  if (e) await buscar(caminho, e);
}
/** Depois de qualquer envio: o que está na tela busca de novo agora, e o resto quando voltar a ser usado. */
export function renovarTudo(): void {
  for (const [caminho, e] of entradas) {
    if (e.ouvintes.size) void buscar(caminho, e);
    else e.buscadaEm = 0;
  }
}

function voltou(): void {
  if (!visivel()) return;
  for (const [caminho, e] of entradas) if (e.ouvintes.size && (e.cada || e.texto === null) && Date.now() - e.buscadaEm > 3000) void buscar(caminho, e);
}
document.addEventListener('visibilitychange', voltou);
addEventListener('online', voltou);

/** Busca e acompanha um endereço do servidor. null = desligada. */
export function useBusca<T>(caminho: string | null, cada = 15_000): Busca<T> {
  const ouvir = useCallback(
    (f: () => void) => {
      if (caminho === null) return () => undefined;
      let e = entradas.get(caminho);
      if (!e) entradas.set(caminho, (e = { estado: ESPERANDO, texto: null, ouvintes: new Set(), cada, buscadaEm: 0, vez: 0 }));
      const entrada = e;
      const primeira = !entrada.ouvintes.size;
      entrada.ouvintes.add(f);
      entrada.cada = cada;
      if (primeira) {
        const idade = Date.now() - entrada.buscadaEm;
        if (idade > 3000) void buscar(caminho, entrada);
        else agendar(caminho, entrada, cada);
      }
      return () => {
        entrada.ouvintes.delete(f);
        if (!entrada.ouvintes.size) clearTimeout(entrada.relogio);
      };
    },
    [caminho, cada],
  );
  return useSyncExternalStore(ouvir, () => (caminho === null ? DESLIGADA : (entradas.get(caminho)?.estado ?? ESPERANDO))) as Busca<T>;
}

const NADA: never[] = [];
export function useLista<T>(caminho: string | null, cada?: number): Omit<Busca<T[]>, 'dados'> & { dados: T[] } {
  const b = useBusca<T[]>(caminho, cada);
  return { ...b, dados: b.dados ?? NADA };
}
