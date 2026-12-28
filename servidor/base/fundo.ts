import { registrar } from './erro';

const andando = new Set<Promise<unknown>>();

/** O que não precisa segurar a resposta, como enviar avisos. Falhar aqui não desfaz o que a pessoa fez. */
export function emSegundoPlano(nome: string, f: () => Promise<unknown>): void {
  const p = f()
    .catch((erro) => registrar('error', `Falha em segundo plano: ${nome}`, { erro: String(erro) }))
    .finally(() => andando.delete(p));
  andando.add(p);
}

/** Antes de desligar, espera o que já começou. */
export const terminarFundo = async (): Promise<void> => {
  while (andando.size) await Promise.all(andando);
};

/* A resposta do mapa fica pronta na memória. Cada mudança na cidade faz a próxima leitura ir ao banco. */
const versoes = new Map<string, number>();
export const versaoDa = (cidadeId: string) => versoes.get(cidadeId) ?? 0;
export const mudou = (cidadeId: string) => void versoes.set(cidadeId, versaoDa(cidadeId) + 1);
