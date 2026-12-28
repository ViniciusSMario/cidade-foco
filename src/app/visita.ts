import { httpsCallable } from 'firebase/functions';
import { useEffect } from 'react';
import { MINUTOS_MESMA_VISITA, diaBrasilia } from '@shared/regras';
import type { VisitaEntrada } from '@shared/tipos';
import { auth, functions } from '@/firebase/conexao';

const chave = (cidadeId: string) => `cidade-alerta:visita:${cidadeId}`;
let enviando = false;

/**
 * Soma esta visita. Só o próprio aparelho sabe quando veio pela última vez; o servidor recebe
 * "primeira do dia" e "aparelho novo", sem nada que identifique alguém.
 */
async function contar(cidadeId: string): Promise<void> {
  if (enviando || navigator.webdriver || document.visibilityState !== 'visible') return;
  enviando = true;
  try {
    const agora = Date.now();
    const ultima = Number(localStorage.getItem(chave(cidadeId))) || 0;
    if (agora - ultima < MINUTOS_MESMA_VISITA * 60_000) return;
    await auth.authStateReady();
    if (auth.currentUser && !auth.currentUser.isAnonymous) return; // quem administra não infla a conta
    // Marca antes de enviar: quem sai da página no meio do envio não conta duas vezes
    localStorage.setItem(chave(cidadeId), String(agora));
    await httpsCallable<VisitaEntrada>(functions, 'contarVisita')({
      cidadeId,
      primeiraDoDia: !ultima || diaBrasilia(ultima) !== diaBrasilia(agora),
      aparelhoNovo: !ultima,
    }).catch((e: unknown) => {
      if (ultima) localStorage.setItem(chave(cidadeId), String(ultima));
      else localStorage.removeItem(chave(cidadeId));
      throw e;
    });
  } catch {
    // Sem internet ou sem armazenamento: a visita não entra na conta, e o site segue normal
  } finally {
    enviando = false;
  }
}

/** Também conta quando o app instalado, que fica aberto por dias, volta para a frente. */
export function useContarVisita(cidadeId: string): void {
  useEffect(() => {
    const f = () => void contar(cidadeId);
    f();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [cidadeId]);
}
