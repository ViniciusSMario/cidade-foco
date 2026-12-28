import { randomBytes } from 'node:crypto';
import { z, type ZodType } from 'zod';
import { CATEGORIAS_IDS } from '@shared/categorias';
import type { Administrador, Cidade, ComId, Ponto } from '@shared/tipos';
import { banco, lista } from './banco';
import { Erro } from './erro';
import { codigoDaRede } from './limite';

export const slug = z.string().regex(/^[a-z0-9-]{2,60}$/, 'Identificador inválido.');
export const idOcorrencia = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/, 'Ocorrência inválida.');
export const ponto = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }) satisfies ZodType<Ponto>;
export const categoria = z.enum(CATEGORIAS_IDS, 'Escolha a categoria.');
export const novoId = () => randomBytes(15).toString('base64url');

export type Admin = ComId<Administrador>;
export interface Morador {
  /** Código do aparelho. Nasce no primeiro envio: quem só olha não tem. */
  uid: string;
  rede: string | null;
}

/** O que o site pode pedir ao servidor. `quem` é conferido antes de qualquer outra coisa. */
export type Acao =
  | { quem: 'morador'; fazer: (dados: unknown, m: Morador) => Promise<unknown> }
  | { quem: 'qualquer'; fazer: (dados: unknown, rede: string | null) => Promise<unknown> }
  | { quem: 'admin'; fazer: (dados: unknown, admin: Admin) => Promise<unknown> };

function ler<T>(esquema: ZodType<T>, dados: unknown): T {
  // O texto abaixo só vale onde o esquema não define mensagem própria (o padrão da biblioteca é em inglês)
  const r = esquema.safeParse(dados, { error: () => 'Dados inválidos. Recarregue a página e tente de novo.' });
  if (r.success) return r.data;
  throw new Erro('dados-invalidos', r.error.issues[0]?.message ?? 'Dados inválidos.');
}

export const deMorador = <T>(esquema: ZodType<T>, f: (e: T, m: Morador) => Promise<unknown>): Acao => ({
  quem: 'morador',
  fazer: async (d, m) => f(ler(esquema, d), m),
});
export const deQualquer = <T>(esquema: ZodType<T>, f: (e: T, rede: string | null) => Promise<unknown>): Acao => ({
  quem: 'qualquer',
  fazer: async (d, rede) => f(ler(esquema, d), rede),
});

const semAcesso = () => new Erro('sem-permissao', 'Você não tem acesso a esta área.');
export const administra = (a: Admin, cidadeId: string) => a.papel === 'geral' || a.cidades.includes(cidadeId);
export function exigirCidade(a: Admin, cidadeId: string): void {
  if (!administra(a, cidadeId)) throw semAcesso();
}
export function exigirGeral(a: Admin): void {
  if (a.papel !== 'geral') throw semAcesso();
}

/** Só quem administra a cidade do pedido. */
export const deAdminDaCidade = <T extends { cidadeId: string }>(esquema: ZodType<T>, f: (e: T, a: Admin) => Promise<unknown>): Acao => ({
  quem: 'admin',
  fazer: async (d, a) => {
    const e = ler(esquema, d);
    exigirCidade(a, e.cidadeId);
    return f(e, a);
  },
});
export const deAdminGeral = <T>(esquema: ZodType<T>, f: (e: T, a: Admin) => Promise<unknown>): Acao => ({
  quem: 'admin',
  fazer: async (d, a) => {
    exigirGeral(a);
    return f(ler(esquema, d), a);
  },
});
/** Para o que é só da própria pessoa da equipe. */
export const deAlgumAdmin = <T>(esquema: ZodType<T>, f: (e: T, a: Admin) => Promise<unknown>): Acao => ({
  quem: 'admin',
  fazer: async (d, a) => f(ler(esquema, d), a),
});

/* ---------- Cidade ---------- */

export interface LinhaCidade {
  id: string; nome: string; uf: string; codigo_ibge: string; centro_lat: number; centro_lng: number; zoom: number;
  sul: number; oeste: number; norte: number; leste: number; categorias: string; ativa: number;
  fotos_exigem_aprovacao: number; relatos_para_avisar: number; email_contato: string;
}
export const lerCidade = (l: LinhaCidade): ComId<Cidade> => ({
  id: l.id,
  nome: l.nome,
  uf: l.uf,
  codigoIbge: l.codigo_ibge,
  centro: { lat: l.centro_lat, lng: l.centro_lng },
  zoom: l.zoom,
  limites: { sul: l.sul, oeste: l.oeste, norte: l.norte, leste: l.leste },
  categorias: lista(l.categorias),
  ativa: Boolean(l.ativa),
  fotosExigemAprovacao: Boolean(l.fotos_exigem_aprovacao),
  relatosParaAvisar: l.relatos_para_avisar,
  emailContato: l.email_contato,
});
export async function buscarCidade(id: string): Promise<ComId<Cidade> | undefined> {
  const l = await banco.uma<LinhaCidade>('SELECT * FROM cidades WHERE id = ?', [id]);
  return l && lerCidade(l);
}
/** Cidade desligada sai do ar com tudo o que há dentro dela. */
export async function cidadeNoAr(id: string): Promise<ComId<Cidade>> {
  const c = await buscarCidade(id);
  if (!c?.ativa) throw new Erro('nao-encontrado', 'Esta cidade ainda não está disponível.');
  return c;
}

/* ---------- Suspensões ---------- */

export async function exigirNaoBloqueado(cidadeId: string, uid: string): Promise<void> {
  if (await banco.uma('SELECT uid FROM bloqueados WHERE cidade_id = ? AND uid = ?', [cidadeId, uid]))
    throw new Erro('sem-permissao', 'O envio de relatos foi suspenso neste aparelho.');
}

/** O código guardado só vale dentro de um relato. Por isso a rede de agora é comparada com cada suspensão ainda em vigor. */
export async function exigirRedeLivre(cidadeId: string, rede: string): Promise<void> {
  const emVigor = await banco.linhas<{ ocorrencia_id: string; rede: string }>(
    'SELECT ocorrencia_id, rede FROM bloqueados WHERE cidade_id = ? AND rede_ate > ? LIMIT 200',
    [cidadeId, Date.now()],
  );
  for (const b of emVigor)
    if ((await codigoDaRede(b.ocorrencia_id, rede)) === b.rede)
      throw new Erro('sem-permissao', 'O envio de relatos novos está suspenso nesta internet por alguns dias.');
}
