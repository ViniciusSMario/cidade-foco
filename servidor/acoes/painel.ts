import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { emailValido } from '@shared/texto';
import { TIPOS_ORGAO } from '@shared/tipos';
import { categoria, deAdminDaCidade, deAdminGeral, deAlgumAdmin, novoId, ponto, slug } from '../base/acesso';
import { avisar } from '../base/avisos';
import { banco } from '../base/banco';
import { config } from '../base/config';
import { Erro } from '../base/erro';
import { emSegundoPlano, mudou } from '../base/fundo';
import { criarLinkSenha } from './conta';
import { aparelho } from './moradores';

const texto = (min: number, max: number, nome: string) =>
  z.string().trim().min(min, `Preencha ${nome}.`).max(max, `Encurte ${nome}: o máximo é ${max} letras.`);

/* ---------- Cidade ---------- */

const ajustes = z.object({
  centro: ponto,
  zoom: z.number().min(8).max(18),
  categorias: z.array(categoria).max(10),
  fotosExigemAprovacao: z.boolean(),
  relatosParaAvisar: z.number().int().min(1).max(50),
  emailContato: z.string().trim().refine((e) => !e || emailValido(e), 'Confira o e-mail. Ele parece incompleto.'),
});
type Ajustes = z.infer<typeof ajustes>;

const colunas = (a: Partial<Ajustes>): Record<string, unknown> => ({
  ...(a.centro && { centro_lat: a.centro.lat, centro_lng: a.centro.lng }),
  ...(a.zoom !== undefined && { zoom: a.zoom }),
  ...(a.categorias && { categorias: JSON.stringify([...new Set(a.categorias)]) }),
  ...(a.fotosExigemAprovacao !== undefined && { fotos_exigem_aprovacao: a.fotosExigemAprovacao }),
  ...(a.relatosParaAvisar !== undefined && { relatos_para_avisar: a.relatosParaAvisar }),
  ...(a.emailContato !== undefined && { email_contato: a.emailContato }),
});
/** Os nomes das colunas vêm sempre deste arquivo, nunca do pedido. */
async function gravar(tabela: string, chaves: Record<string, unknown>, valores: Record<string, unknown>): Promise<void> {
  const tudo = { ...chaves, ...valores };
  await banco.mudar(
    `INSERT INTO ${tabela} (${Object.keys(tudo).join(', ')}) VALUES (?) ON DUPLICATE KEY UPDATE ${Object.keys(valores).map((c) => `${c} = VALUES(${c})`).join(', ')}`,
    [Object.values(tudo)],
  );
}

export const ajustarCidade = deAdminDaCidade(ajustes.partial().extend({ cidadeId: slug }), async ({ cidadeId, ...a }) => {
  const c = colunas(a);
  if (!Object.keys(c).length) throw new Erro('dados-invalidos', 'Nada para salvar.');
  await banco.mudar(`UPDATE cidades SET ${Object.keys(c).map((n) => `${n} = ?`).join(', ')} WHERE id = ?`, [...Object.values(c), cidadeId]);
  mudou(cidadeId);
  return { ok: true };
});

const limites = z
  .object({ sul: z.number(), oeste: z.number(), norte: z.number(), leste: z.number() })
  .refine((l) => l.sul < l.norte && l.oeste < l.leste, 'Confira os limites do mapa.');
const cidadeInteira = ajustes.extend({
  cidadeId: slug.min(3),
  nome: texto(2, 80, 'o nome'),
  uf: z.string().regex(/^[A-Z]{2}$/, 'A sigla do estado tem duas letras.'),
  codigoIbge: z.string().regex(/^\d{7}$/, 'O código do IBGE tem 7 números.'),
  limites,
  ativa: z.boolean(),
});
export const salvarCidade = deAdminGeral(cidadeInteira, async ({ cidadeId, nome, uf, codigoIbge, limites: l, ativa, ...a }) => {
  await gravar('cidades', { id: cidadeId }, { nome, uf, codigo_ibge: codigoIbge, sul: l.sul, oeste: l.oeste, norte: l.norte, leste: l.leste, ativa, ...colunas(a) });
  mudou(cidadeId);
  return { ok: true };
});

/* ---------- Bairros e telefones ---------- */

export const salvarBairro = deAdminDaCidade(
  z.object({ cidadeId: slug, id: slug, nome: texto(2, 80, 'o nome'), centro: ponto, tipo: z.enum(['urbano', 'rural']), ativo: z.boolean() }),
  async ({ cidadeId, id, nome, centro, tipo, ativo }) => {
    await gravar('bairros', { cidade_id: cidadeId, id }, { nome, lat: centro.lat, lng: centro.lng, tipo, ativo });
    mudou(cidadeId);
    return { ok: true };
  },
);
export const apagarPedidoBairro = deAdminDaCidade(z.object({ cidadeId: slug, id: slug }), async ({ cidadeId, id }) => {
  await banco.mudar('DELETE FROM pedidos_bairro WHERE cidade_id = ? AND id = ?', [cidadeId, id]);
  return { ok: true };
});

export const salvarContato = deAdminDaCidade(
  z.object({
    cidadeId: slug,
    /** Sem id = telefone novo. */
    id: slug.default(() => randomBytes(8).toString('hex')),
    nome: texto(2, 60, 'o nome'),
    telefone: z.string().regex(/^[0-9() -]{3,20}$/, 'Confira o telefone.'),
    sobre: z.string().trim().max(120, 'A observação está longa demais.'),
    categorias: z.array(categoria).max(10),
  }),
  async ({ cidadeId, id, nome, telefone, sobre, categorias }) => {
    await gravar('contatos', { cidade_id: cidadeId, id }, { nome, telefone, sobre, categorias: JSON.stringify([...new Set(categorias)]) });
    mudou(cidadeId);
    return { ok: true };
  },
);
export const apagarContato = deAdminDaCidade(z.object({ cidadeId: slug, id: slug }), async ({ cidadeId, id }) => {
  await banco.mudar('DELETE FROM contatos WHERE cidade_id = ? AND id = ?', [cidadeId, id]);
  mudou(cidadeId);
  return { ok: true };
});

/* ---------- Comunicados ---------- */

const idComunicado = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/);
export const salvarComunicado = deAdminDaCidade(
  z.object({
    cidadeId: slug,
    id: idComunicado.optional(),
    titulo: texto(5, 120, 'o título'),
    texto: texto(10, 2000, 'o texto'),
    orgaoNome: texto(2, 80, 'o nome do órgão'),
    orgaoTipo: z.enum(TIPOS_ORGAO),
    categoria: categoria.nullable(),
    bairros: z.array(slug).max(200),
    link: z.string().max(500).refine((l) => !l || (/^https:\/\/\S{4,}$/.test(l) && URL.canParse(l)), 'O link precisa começar com https://'),
    publicado: z.boolean(),
    inicioEm: z.number().int().positive(),
    fimEm: z.number().int().positive().nullable(),
  }),
  async (c, admin) => {
    const { cidadeId } = c;
    const antes = c.id ? await banco.uma<{ publicado: number }>('SELECT publicado FROM comunicados WHERE id = ? AND cidade_id = ?', [c.id, cidadeId]) : null;
    if (c.id && !antes) throw new Erro('nao-encontrado', 'Este comunicado foi excluído.');
    const id = c.id ?? novoId();
    const dados = [c.titulo, c.texto, c.orgaoNome, c.orgaoTipo, c.categoria, JSON.stringify([...new Set(c.bairros)]), c.link, c.publicado, c.inicioEm, c.fimEm];
    if (antes)
      await banco.mudar(
        `UPDATE comunicados SET titulo = ?, texto = ?, orgao_nome = ?, orgao_tipo = ?, categoria = ?, bairros = ?, link = ?, publicado = ?,
         inicio_em = ?, fim_em = ? WHERE id = ? AND cidade_id = ?`,
        [...dados, id, cidadeId],
      );
    else
      await banco.mudar(
        `INSERT INTO comunicados (titulo, texto, orgao_nome, orgao_tipo, categoria, bairros, link, publicado, inicio_em, fim_em, id, cidade_id, criado_por, criado_em)
         VALUES (?)`,
        [[...dados, id, cidadeId, admin.id, Date.now()]],
      );
    mudou(cidadeId);
    if (c.publicado && !antes?.publicado && !(c.fimEm && c.fimEm < Date.now()))
      emSegundoPlano('aviso de comunicado', () =>
        avisar({
          cidadeId, id: `${id}_oficial`, titulo: `Comunicado oficial: ${c.orgaoNome}`, corpo: c.titulo, caminho: `/${cidadeId}/comunicados`, sobre: 'comunicados',
        }),
      );
    return { id };
  },
);
export const apagarComunicado = deAdminDaCidade(z.object({ cidadeId: slug, id: idComunicado }), async ({ cidadeId, id }) => {
  await banco.mudar('DELETE FROM comunicados WHERE id = ? AND cidade_id = ?', [id, cidadeId]);
  mudou(cidadeId);
  return { ok: true };
});

/* ---------- Equipe ---------- */

const pessoa = z
  .object({
    nome: texto(2, 80, 'o nome'),
    email: z.email('E-mail inválido.').max(190).transform((v) => v.toLowerCase()),
    papel: z.enum(['geral', 'cidade']),
    cidades: z.array(slug).max(50),
    /** A pessoa esqueceu a senha: gera outro link. A senha atual vale até ela criar a nova. */
    novoLink: z.boolean().default(false),
  })
  .refine((a) => a.papel === 'geral' || a.cidades.length > 0, 'Escolha pelo menos uma cidade.');

/** Cria (ou atualiza) um administrador e devolve o link para a pessoa definir a própria senha. */
export const definirAdministrador = deAdminGeral(pessoa, async (e, eu): Promise<{ linkSenha: string | null }> => {
  const atual = await banco.uma<{ id: string }>('SELECT id FROM administradores WHERE email = ?', [e.email]);
  if (atual?.id === eu.id && e.papel !== 'geral') throw new Erro('fora-de-hora', 'Você não pode tirar o próprio acesso geral.');
  const id = atual?.id ?? novoId();
  const cidades = JSON.stringify(e.papel === 'geral' ? [] : [...new Set(e.cidades)]);
  if (atual) await banco.mudar('UPDATE administradores SET nome = ?, papel = ?, cidades = ? WHERE id = ?', [e.nome, e.papel, cidades, id]);
  else
    await banco.mudar('INSERT INTO administradores (id, nome, email, papel, cidades, senha, criado_em) VALUES (?)', [
      [id, e.nome, e.email, e.papel, cidades, null, Date.now()],
    ]);
  return { linkSenha: atual && !e.novoLink ? null : `${config.urlPublica}/admin/senha#${await criarLinkSenha(id)}` };
});

export const removerAdministrador = deAdminGeral(z.object({ uid: z.string().min(1).max(60) }), async ({ uid }, eu) => {
  if (uid === eu.id) throw new Erro('fora-de-hora', 'Você não pode remover o próprio acesso.');
  // Leva junto as sessões abertas e os aparelhos que recebiam avisos
  await banco.mudar('DELETE FROM administradores WHERE id = ?', [uid]);
  return { ok: true };
});

/** Liga ou desliga, neste aparelho, o aviso de relato novo para quem administra. */
export const definirAparelhoAdmin = deAlgumAdmin(z.object({ aparelho, ligado: z.boolean() }), async ({ aparelho: a, ligado }, eu) => {
  const id = createHash('sha256').update(a.endpoint).digest('hex').slice(0, 32);
  if (ligado) await gravar('aparelhos_admin', { admin_id: eu.id, id }, { ...a, em: Date.now() });
  else await banco.mudar('DELETE FROM aparelhos_admin WHERE admin_id = ? AND id = ?', [eu.id, id]);
  return { aparelhoId: id };
});
