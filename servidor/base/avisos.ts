import { generateVAPIDKeys, sendNotification, type VapidKeys } from 'web-push';
import type { CategoriaId } from '@shared/categorias';
import type { Aparelho } from '@shared/tipos';
import { banco, lista, transacao } from './banco';
import { config } from './config';
import { registrar } from './erro';
import { segredo } from './limite';

const HORA = 3_600_000;

/** O par de chaves que prova ao navegador que o aviso é deste site. Trocar desliga os avisos de todo mundo. */
const chaves = async () =>
  JSON.parse(await segredo('chaves_avisos', () => JSON.stringify(generateVAPIDKeys()))) as VapidKeys;
export const chavePublicaDosAvisos = async () => (await chaves()).publicKey;

export interface Envio {
  aparelho: Aparelho;
  dados: Record<string, string>;
  /** Por quantos segundos o aviso ainda serve, se o aparelho estiver desligado. */
  validade: number;
}
/** Devolve, na ordem, quais aparelhos não existem mais. */
export type Entregar = (envios: Envio[]) => Promise<boolean[]>;

const AO_MESMO_TEMPO = 20;

/** Entrega direto ao serviço de avisos do navegador de cada pessoa (Google, Apple, Mozilla ou Microsoft). */
export const entregar: Entregar = async (envios) => {
  const sumiram = envios.map(() => false);
  if (config.avisosSimulados || !envios.length) return sumiram;
  const { publicKey, privateKey } = await chaves();
  const subject = config.urlPublica.startsWith('https://') ? config.urlPublica : 'https://cidadeinfoco.online';
  let proximo = 0;
  let falhas = 0;
  let exemplo = '';
  const trabalhar = async () => {
    while (proximo < envios.length) {
      const i = proximo++;
      const { aparelho, dados, validade } = envios[i];
      try {
        await sendNotification(
          { endpoint: aparelho.endpoint, keys: { p256dh: aparelho.p256dh, auth: aparelho.auth } },
          JSON.stringify(dados),
          { TTL: validade, urgency: 'high', timeout: 10_000, vapidDetails: { subject, publicKey, privateKey } },
        );
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        sumiram[i] = status === 404 || status === 410;
        if (!sumiram[i]) {
          falhas++;
          exemplo = String(status ?? e);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AO_MESMO_TEMPO, envios.length) }, trabalhar));
  if (falhas) registrar('warn', 'Avisos não entregues', { falhas, de: envios.length, exemplo });
  return sumiram;
};

interface Mensagem {
  cidadeId: string;
  /** O mesmo id nunca é enviado duas vezes. */
  id: string;
  titulo: string;
  corpo: string;
  caminho: string;
}
const dadosDe = (m: Mensagem) => ({ titulo: m.titulo, corpo: m.corpo, caminho: m.caminho, etiqueta: m.id });
const concluir = (m: Mensagem, situacao: string, aparelhos: number) =>
  banco.mudar('UPDATE avisos SET situacao = ?, aparelhos = ? WHERE cidade_id = ? AND id = ?', [situacao, aparelhos, m.cidadeId, m.id]);
const CRIAR = 'INSERT IGNORE INTO avisos (cidade_id, id, titulo, corpo, caminho, para_admin, aparelhos, situacao, criado_em) VALUES (?)';
const linhaAviso = (m: Mensagem, paraAdmin: boolean) => [
  [m.cidadeId, m.id, m.titulo, m.corpo, m.caminho, paraAdmin, 0, 'enviando', Date.now()],
];

type LinhaInscricao = Aparelho & { uid: string; bairros: string; categorias: string };

/**
 * Avisa os moradores que pediram. `sobre` diz o assunto: um tipo de problema em um bairro, ou um comunicado.
 *
 * `teto` limita os avisos por hora. Quem segue o bairro e quem segue a cidade inteira têm tetos separados. Acima dele
 * a pessoa fica de fora deste aviso; o relato continua no mapa.
 */
export async function avisar(
  m: Mensagem & {
    sobre: { bairroId: string; categoria: CategoriaId } | 'comunicados';
    teto?: { tipo: string; bairro: number; cidade: number };
  },
): Promise<void> {
  const { sobre, teto } = m;
  const hora = Math.floor(Date.now() / HORA);
  const livre = await transacao(async (tx) => {
    if (!(await tx.mudar(CRIAR, linhaAviso(m, false)))) return null; // já enviado
    if (!teto || sobre === 'comunicados') return { bairro: true, cidade: true };
    const cabe = async (quem: string, max: number) => {
      const id = `aviso_${teto.tipo}_${m.cidadeId}_${quem}_${sobre.categoria}_h${hora}`;
      await tx.mudar('INSERT INTO limites (id, n, expira_em) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE n = n + 1', [id, (hora + 2) * HORA]);
      return (await tx.uma<{ n: number }>('SELECT n FROM limites WHERE id = ?', [id]))!.n <= max;
    };
    return { bairro: await cabe(sobre.bairroId, teto.bairro), cidade: await cabe('~', teto.cidade) };
  });
  if (!livre) return;
  if (!livre.bairro && !livre.cidade) return void (await concluir(m, 'acima do teto', 0));

  const inscritos = await banco.linhas<LinhaInscricao>(
    'SELECT uid, endpoint, p256dh, auth, bairros, categorias FROM inscricoes WHERE cidade_id = ? AND (comunicados = 1 OR ?)',
    [m.cidadeId, sobre !== 'comunicados'],
  );
  const querem = inscritos.filter((i) => {
    if (sobre === 'comunicados') return true;
    if (!lista<CategoriaId>(i.categorias).includes(sobre.categoria)) return false;
    const bairros = lista<string>(i.bairros);
    return bairros.length ? livre.bairro && bairros.includes(sobre.bairroId) : livre.cidade;
  });
  const sumiram = await entregar(querem.map((i) => ({ aparelho: i, dados: dadosDe(m), validade: 21_600 })));
  await esquecerInscricoes(m.cidadeId, querem.filter((_, i) => sumiram[i]).map((i) => i.uid));
  await concluir(m, config.avisosSimulados ? 'simulado' : 'enviado', querem.length);
}

export async function esquecerInscricoes(cidadeId: string, uids: string[]): Promise<void> {
  if (uids.length) await banco.mudar('DELETE FROM inscricoes WHERE cidade_id = ? AND uid IN (?)', [cidadeId, uids]);
}

/** Avisa quem administra a cidade, nos aparelhos em que cada um ativou. Também só uma vez por id. */
export async function avisarAdmins(m: Mensagem): Promise<void> {
  if (!(await banco.mudar(CRIAR, linhaAviso(m, true)))) return;
  // O acesso é conferido agora, e não na ativação: quem saiu da equipe para de receber na hora
  const aparelhos = (
    await banco.linhas<Aparelho & { admin_id: string; id: string; papel: string; cidades: string }>(
      'SELECT p.admin_id, p.id, p.endpoint, p.p256dh, p.auth, a.papel, a.cidades FROM aparelhos_admin p JOIN administradores a ON a.id = p.admin_id',
    )
  ).filter((a) => a.papel === 'geral' || lista<string>(a.cidades).includes(m.cidadeId));
  const sumiram = await entregar(aparelhos.map((a) => ({ aparelho: a, dados: dadosDe(m), validade: 86_400 })));
  for (const a of aparelhos.filter((_, i) => sumiram[i]))
    await banco.mudar('DELETE FROM aparelhos_admin WHERE admin_id = ? AND id = ?', [a.admin_id, a.id]);
  await concluir(m, config.avisosSimulados ? 'simulado' : 'enviado', aparelhos.length);
}
