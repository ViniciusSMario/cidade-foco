interface Contas<U> {
  getUserByEmail(email: string): Promise<U>;
  createUser(dados: { email: string; displayName: string }): Promise<U>;
  deleteUser(uid: string): Promise<void>;
}

/**
 * Acha ou cria a conta de quem vai administrar. Só reaproveita conta que já é da equipe: qualquer pessoa pode
 * cadastrar o e-mail de outra com uma senha própria e esperar o acesso cair nela. Uma conta assim é apagada, e
 * quem é dono do e-mail recebe uma conta nova, em que só ele define a senha.
 */
export async function contaDaEquipe<U extends { uid: string }>(
  contas: Contas<U>,
  ehDaEquipe: (uid: string) => Promise<boolean>,
  dados: { email: string; displayName: string },
): Promise<{ usuario: U; nova: boolean }> {
  const atual = await contas.getUserByEmail(dados.email).catch((erro: { code?: string }) => {
    if (erro.code === 'auth/user-not-found') return null;
    throw erro;
  });
  if (atual && (await ehDaEquipe(atual.uid))) return { usuario: atual, nova: false };
  if (atual) await contas.deleteUser(atual.uid);
  return { usuario: await contas.createUser(dados), nova: true };
}
