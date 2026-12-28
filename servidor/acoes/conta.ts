import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { MIN_SENHA } from '@shared/regras';
import { novoId, type Admin } from '../base/acesso';
import { banco, lista, transacao } from '../base/banco';
import { config } from '../base/config';
import { Erro } from '../base/erro';
import { consumirLimite } from '../base/limite';

const DIA = 86_400_000;
const DIAS_SESSAO = 30;
const resumo = (t: string) => createHash('sha256').update(t).digest('hex');
const novaChave = () => randomBytes(32).toString('base64url');

/* ---------- Senha ---------- */

const CUSTO = { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derivar = (senha: string, sal: Buffer) =>
  new Promise<Buffer>((ok, falhar) => scrypt(senha.normalize('NFC'), sal, 32, CUSTO, (e, k) => (e ? falhar(e) : ok(k))));

export async function guardarSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('base64url')}.${(await derivar(senha, sal)).toString('base64url')}`;
}
async function confere(senha: string, guardada: string | null | undefined): Promise<boolean> {
  // Sem conta também calcula: o tempo da resposta não diz se o e-mail existe
  const [sal, certa] = (guardada ?? `${'A'.repeat(22)}.${'A'.repeat(43)}`).split('.').map((p) => Buffer.from(p, 'base64url'));
  const igual = timingSafeEqual(await derivar(senha, sal), certa);
  return igual && Boolean(guardada);
}

const senhaNova = z.string().min(MIN_SENHA, `A senha precisa de pelo menos ${MIN_SENHA} letras ou números.`).max(200, 'A senha está longa demais.');

/* ---------- Sessão do painel ---------- */

async function abrirSessao(adminId: string): Promise<string> {
  const chave = novaChave();
  await banco.mudar('INSERT INTO sessoes (hash, admin_id, expira_em) VALUES (?, ?, ?)', [resumo(chave), adminId, Date.now() + DIAS_SESSAO * DIA]);
  return chave;
}
export const DURACAO_SESSAO_S = (DIAS_SESSAO * DIA) / 1000;

export async function adminDaSessao(chave: string | undefined): Promise<Admin | null> {
  if (!chave) return null;
  const a = await banco.uma<{ id: string; nome: string; email: string; papel: Admin['papel']; cidades: string; criado_em: number }>(
    'SELECT a.id, a.nome, a.email, a.papel, a.cidades, a.criado_em FROM sessoes s JOIN administradores a ON a.id = s.admin_id WHERE s.hash = ? AND s.expira_em > ?',
    [resumo(chave), Date.now()],
  );
  return a ? { id: a.id, nome: a.nome, email: a.email, papel: a.papel, cidades: lista(a.cidades), criadoEm: a.criado_em } : null;
}
export const fecharSessao = (chave: string) => banco.mudar('DELETE FROM sessoes WHERE hash = ?', [resumo(chave)]);

/* ---------- Entrar, criar senha e primeiro acesso. Devolvem a chave da sessão, que vai em um cookie. ---------- */

const ler = <T>(esquema: z.ZodType<T>, dados: unknown): T => {
  const r = esquema.safeParse(dados, { error: () => 'Confira os campos e tente de novo.' });
  if (r.success) return r.data;
  throw new Erro('dados-invalidos', r.error.issues[0].message);
};
const email = z.string().trim().max(190).toLowerCase();

export async function entrar(dados: unknown, rede: string | null): Promise<string> {
  const e = ler(z.object({ email, senha: z.string().min(1).max(200) }), dados);
  await consumirLimite('entrar', resumo(e.email).slice(0, 24), rede);
  const a = await banco.uma<{ id: string; senha: string | null }>('SELECT id, senha FROM administradores WHERE email = ?', [e.email]);
  if (!(await confere(e.senha, a?.senha))) throw new Erro('sem-permissao', 'E-mail ou senha incorretos.');
  return abrirSessao(a!.id);
}

const HORAS_LINK = 72;
export async function criarLinkSenha(adminId: string): Promise<string> {
  const chave = novaChave();
  await transacao(async (tx) => {
    await tx.mudar('DELETE FROM links_senha WHERE admin_id = ?', [adminId]);
    await tx.mudar('INSERT INTO links_senha (hash, admin_id, expira_em) VALUES (?, ?, ?)', [resumo(chave), adminId, Date.now() + HORAS_LINK * 3_600_000]);
  });
  return chave;
}

async function trocarSenha(adminId: string, senha: string): Promise<void> {
  const guardada = await guardarSenha(senha);
  await transacao(async (tx) => {
    await tx.mudar('UPDATE administradores SET senha = ? WHERE id = ?', [guardada, adminId]);
    await tx.mudar('DELETE FROM links_senha WHERE admin_id = ?', [adminId]);
    await tx.mudar('DELETE FROM sessoes WHERE admin_id = ?', [adminId]); // sai de todos os aparelhos
  });
}

export async function definirSenha(dados: unknown, rede: string | null): Promise<string> {
  const e = ler(z.object({ chave: z.string().max(100), senha: senhaNova }), dados);
  await consumirLimite('entrar', null, rede);
  const l = await banco.uma<{ admin_id: string }>('SELECT admin_id FROM links_senha WHERE hash = ? AND expira_em > ?', [resumo(e.chave), Date.now()]);
  if (!l) throw new Erro('nao-encontrado', 'Este link já foi usado ou venceu. Peça outro a quem administra o site.');
  await trocarSenha(l.admin_id, e.senha);
  return abrirSessao(l.admin_id);
}

/**
 * Cria o primeiro acesso geral ou recupera um que perdeu a senha. Só funciona com a CHAVE_INSTALACAO, que existe apenas
 * nas configurações da hospedagem.
 */
export async function primeiroAcesso(dados: unknown, rede: string | null): Promise<string> {
  const e = ler(z.object({ chave: z.string().max(200), nome: z.string().trim().min(2, 'Escreva o seu nome.').max(80), email: z.email('Confira o e-mail.').max(190).toLowerCase(), senha: senhaNova }), dados);
  await consumirLimite('entrar', null, rede);
  if (config.chaveInstalacao.length < 20) throw new Erro('sem-permissao', 'O primeiro acesso está desligado. Coloque a CHAVE_INSTALACAO nas configurações da hospedagem.');
  if (!timingSafeEqual(Buffer.from(resumo(e.chave)), Buffer.from(resumo(config.chaveInstalacao))))
    throw new Erro('sem-permissao', 'A chave de instalação não confere.');
  await banco.mudar(
    `INSERT INTO administradores (id, nome, email, papel, cidades, senha, criado_em) VALUES (?, ?, ?, 'geral', '[]', NULL, ?)
     ON DUPLICATE KEY UPDATE nome = VALUES(nome), papel = 'geral', cidades = '[]'`,
    [novoId(), e.nome, e.email, Date.now()],
  );
  const { id } = (await banco.uma<{ id: string }>('SELECT id FROM administradores WHERE email = ?', [e.email]))!;
  await trocarSenha(id, e.senha);
  return abrirSessao(id);
}
