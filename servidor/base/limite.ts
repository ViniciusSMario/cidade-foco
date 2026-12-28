import { createHmac, randomBytes } from 'node:crypto';
import { LIMITES_USO, type AcaoLimitada } from '@shared/regras';
import { banco } from './banco';
import { Erro } from './erro';

/** Um valor secreto criado na primeira vez e guardado no banco. Se dois processos tentarem juntos, vale um só. */
export async function segredo(chave: string, criar: () => string): Promise<string> {
  const ler = () => banco.uma<{ valor: string }>('SELECT valor FROM sistema WHERE chave = ?', [chave]);
  const atual = await ler();
  if (atual) return atual.valor;
  await banco.mudar('INSERT IGNORE INTO sistema (chave, valor) VALUES (?, ?)', [chave, criar()]);
  return (await ler())!.valor;
}

let sal: Promise<string> | null = null;
/** Nunca guarda IP em texto: só o resultado embaralhado com um segredo aleatório. */
async function embaralhar(texto: string): Promise<string> {
  sal ??= segredo('sal', () => randomBytes(32).toString('hex')).catch((e) => {
    sal = null;
    throw e;
  });
  return createHmac('sha256', await sal).update(texto).digest('hex');
}

/** Código da rede que só vale dentro de uma ocorrência: não dá para seguir ninguém de um relato a outro. */
export const codigoDaRede = async (ocorrenciaId: string, rede: string) =>
  (await embaralhar(`${ocorrenciaId}|${rede}`)).slice(0, 16);

const HORA = 3_600_000;

/**
 * uid null = ação de quem só olha, sem sessão: conta apenas pela rede.
 * rede null = não dá para saber a rede (desenvolvimento): conta apenas pela pessoa.
 */
export async function consumirLimite(acao: AcaoLimitada, uid: string | null, rede: string | null): Promise<void> {
  const l = { porRedeDia: 0, ...LIMITES_USO[acao] };
  const agora = Date.now();
  const hora = Math.floor(agora / HORA);
  const dia = Math.floor(agora / (24 * HORA));
  const codigo = rede === null ? null : (await embaralhar(rede)).slice(0, 24);
  const baldes = [
    { de: uid && `u_${uid}`, em: `h${hora}`, max: l.porPessoaHora, dura: 2 * HORA },
    { de: uid && `u_${uid}`, em: `d${dia}`, max: l.porPessoaDia, dura: 48 * HORA },
    { de: codigo && `r_${codigo}`, em: `h${hora}`, max: l.porRedeHora, dura: 2 * HORA },
    { de: codigo && `r_${codigo}`, em: `d${dia}`, max: l.porRedeDia, dura: 48 * HORA },
  ]
    .filter((b) => b.de && b.max)
    .map((b) => ({ id: `${acao}_${b.de}_${b.em}`, max: b.max, expira: agora + b.dura }));
  if (!baldes.length) return;

  // Confere, soma e confere de novo: numa rajada todos leem o mesmo valor antigo
  const conferir = async (cabeMais: number) => {
    const usados = await banco.linhas<{ id: string; n: number }>('SELECT id, n FROM limites WHERE id IN (?)', [baldes.map((b) => b.id)]);
    if (usados.some((u) => u.n + cabeMais > baldes.find((b) => b.id === u.id)!.max))
      throw new Erro('muitos-envios', 'Você fez muitos envios em pouco tempo. Tente de novo mais tarde.');
  };
  await conferir(1);
  await banco.mudar('INSERT INTO limites (id, n, expira_em) VALUES ? ON DUPLICATE KEY UPDATE n = n + 1', [
    baldes.map((b) => [b.id, 1, b.expira]),
  ]);
  await conferir(0);
}
