import { z } from 'zod';
import { definicao } from '@shared/categorias';
import { MAX_BYTES_FOTO, MAX_FOTOS, MAX_FOTOS_RELATO, fotosAceitas } from '@shared/regras';
import { STATUS_ATIVOS, type FotoResposta } from '@shared/tipos';
import { cidadeNoAr, deAdminDaCidade, deMorador, exigirNaoBloqueado, idOcorrencia, slug } from '../base/acesso';
import { avisarAdmins } from '../base/avisos';
import { banco, transacao, type Conexao } from '../base/banco';
import { Erro } from '../base/erro';
import { apagarArquivo, guardarFoto } from '../base/fotos';
import { emSegundoPlano, mudou } from '../base/fundo';
import { consumirLimite } from '../base/limite';
import { buscarOcorrencia, indisponivel, type Interna } from '../base/ocorrencias';

const esquemaFoto = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  // Em base64, cada 3 bytes viram 4 letras
  jpeg: z.string().min(100, 'Foto inválida.').max(Math.ceil(MAX_BYTES_FOTO / 3) * 4, 'A foto está grande demais.'),
  depois: z.boolean().default(false),
});
type Entrada = z.infer<typeof esquemaFoto>;

/** uid null = a administração, que só respeita o total. */
async function conferirVaga(c: Conexao, { cidadeId, ocorrenciaId, depois }: Entrada, uid: string | null): Promise<Interna> {
  const oc = await buscarOcorrencia(cidadeId, ocorrenciaId, c);
  if (!oc || (uid && !oc.visivel)) throw indisponivel();
  const fase = depois ? 'depois' : 'antes';
  if (uid && !fotosAceitas(oc, Date.now())[fase])
    throw new Erro('fora-de-hora', STATUS_ATIVOS.includes(oc.status) ? 'Este relato não aceita foto de como ficou.' : 'Este relato já foi fechado e não aceita mais fotos.');
  const { total, minhas } = (await c.uma<{ total: number; minhas: number }>(
    'SELECT COUNT(*) total, COALESCE(SUM(uid = ?), 0) minhas FROM fotos WHERE ocorrencia_id = ? AND depois = ?',
    [uid, ocorrenciaId, depois],
  ))!;
  if (total >= MAX_FOTOS_RELATO[fase]) throw new Erro('muitos-envios', 'Este relato já tem o máximo de fotos.');
  // Uma pessoa não ocupa todas as vagas com fotos que ninguém avaliou ainda
  if (minhas >= MAX_FOTOS) throw new Erro('muitos-envios', `Você já mandou ${MAX_FOTOS} fotos deste relato. Espere a análise delas.`);
  return oc;
}

async function juntarFoto(e: Entrada, uid: string | null, aprovada: boolean): Promise<Interna> {
  // Antes, para não gastar tempo com uma foto que não cabe. Depois, com o relato travado, para envios simultâneos não passarem do limite
  await conferirVaga(banco, e, uid);
  const foto = await guardarFoto(Buffer.from(e.jpeg, 'base64'), e.ocorrenciaId);
  if (!foto) throw new Erro('dados-invalidos', 'Não foi possível ler esta foto.');
  try {
    const oc = await transacao(async (tx) => {
      await tx.uma('SELECT id FROM ocorrencias WHERE id = ? FOR UPDATE', [e.ocorrenciaId]);
      const oc = await conferirVaga(tx, e, uid);
      await tx.mudar('INSERT INTO fotos (caminho, ocorrencia_id, largura, altura, aprovada, em, depois, uid) VALUES (?)', [
        [foto.caminho, e.ocorrenciaId, foto.largura, foto.altura, aprovada, Date.now(), e.depois, aprovada ? null : uid],
      ]);
      return oc;
    });
    mudou(e.cidadeId);
    return oc;
  } catch (erro) {
    await apagarArquivo(foto.caminho);
    throw erro;
  }
}

const HORA = 3_600_000;

/** De qualquer morador: quem relatou, logo ao criar ou dias depois, e os vizinhos. */
export const enviarFoto = deMorador(esquemaFoto, async (e, { uid, rede }): Promise<FotoResposta> => {
  const [cidade] = await Promise.all([cidadeNoAr(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('enviarFoto', uid, rede);
  const aprovada = !cidade.fotosExigemAprovacao;
  const oc = await juntarFoto(e, uid, aprovada);
  const agora = Date.now();
  // As que chegam com o relato já foram avisadas por ele. Das outras, um aviso por hora: a fila é a mesma
  if (!aprovada && !(oc.autorUid === uid && agora - oc.criadaEm < HORA))
    emSegundoPlano('aviso de foto', () =>
      avisarAdmins({
        cidadeId: e.cidadeId,
        id: `fotos_${Math.floor(agora / HORA)}`,
        titulo: e.depois ? 'Foto de como ficou, para analisar' : 'Foto nova para analisar',
        corpo: `${definicao(oc).problema}, ${oc.bairroNome}. Ela só aparece no site depois da sua aprovação.`,
        caminho: `/admin/${e.cidadeId}/fotos`,
      }),
    );
  return { emAnalise: !aprovada };
});

/** Pelo painel a foto já entra aprovada, em relato aberto, fechado ou oculto. */
export const enviarFotoDoPainel = deAdminDaCidade(esquemaFoto, async (e): Promise<FotoResposta> => {
  await juntarFoto(e, null, true);
  return { emAnalise: false };
});
