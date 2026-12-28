import { onAuthStateChanged, signInAnonymously, signOut, type User } from 'firebase/auth';
import { useSyncExternalStore } from 'react';
import { auth, canalDeSaida } from './conexao';

let atual: User | null | undefined;
const ouvintes = new Set<() => void>();
onAuthStateChanged(auth, (u) => {
  atual = u;
  ouvintes.forEach((f) => f());
});

/** undefined enquanto o Firebase ainda não respondeu. */
export const useUsuario = (): User | null | undefined =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => atual,
  );

/**
 * A sessão anônima só nasce quando a pessoa faz algo (relatar, confirmar, acompanhar).
 * Quem apenas olha o mapa não recebe identificação nenhuma.
 */
export async function garantirSessao(): Promise<User> {
  await auth.authStateReady();
  return auth.currentUser ?? (await signInAnonymously(auth)).user;
}

/** Sai e apaga do aparelho o que esta conta possa ter aberto pelo mapa, como o link de um relato oculto. */
export async function sairDoPainel(): Promise<void> {
  await signOut(auth);
  canalDeSaida?.postMessage(null);
  const bancos = (await indexedDB.databases?.().catch(() => [])) ?? [];
  const apagados = bancos
    .filter((b) => b.name?.startsWith('firestore/'))
    .map((b) => new Promise((ok) => {
      const pedido = indexedDB.deleteDatabase(b.name!);
      pedido.onsuccess = pedido.onerror = ok;
    }));
  // Se outra aba ainda segurar o banco, ele é apagado quando ela fechar
  await Promise.race([Promise.all(apagados), new Promise((ok) => setTimeout(ok, 2000))]);
  location.replace('/admin'); // recarrega, para nada ficar na memória da página
}
