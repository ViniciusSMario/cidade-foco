import { randomUUID } from 'node:crypto';
import { logger } from 'firebase-functions/v2';
import sharp from 'sharp';
import { LADO_FOTO, MAX_BYTES_FOTO } from '@shared/regras';
import type { Foto, Ocorrencia } from '@shared/tipos';
import { bucket, db } from './firebase';
import { refs } from './refs';

/** Curto, para uma foto tirada do ar não continuar abrindo do cache por muito tempo. */
const CACHE_PUBLICO = 'public, max-age=3600';

const ehJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * Refaz a imagem do zero: gira conforme a câmera, reduz e descarta todos os metadados
 * (o GPS da foto denunciaria a casa de quem tirou). O original não é guardado.
 */
export async function guardarFoto(
  bytes: Buffer,
  destino: { cidadeId: string; ocorrenciaId: string; aprovada: boolean },
): Promise<Foto | null> {
  if (bytes.length > MAX_BYTES_FOTO || !ehJpeg(bytes)) return null;
  let imagem;
  try {
    imagem = await sharp(bytes, { limitInputPixels: LADO_FOTO * LADO_FOTO, failOn: 'error' })
      .rotate()
      .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch (erro) {
    logger.warn('Foto recusada', { ocorrenciaId: destino.ocorrenciaId, erro: String(erro) });
    return null;
  }
  const pasta = destino.aprovada ? 'publico' : 'pendentes';
  const caminho = `${pasta}/${destino.cidadeId}/${destino.ocorrenciaId}/${randomUUID()}.jpg`;
  await bucket().file(caminho).save(imagem.data, {
    resumable: false,
    contentType: 'image/jpeg',
    metadata: { cacheControl: destino.aprovada ? CACHE_PUBLICO : 'private, no-store' },
  });
  return { caminho, largura: imagem.info.width, altura: imagem.info.height };
}

export async function publicarFoto(foto: Foto): Promise<Foto> {
  const caminho = foto.caminho.replace(/^pendentes\//, 'publico/');
  await bucket().file(foto.caminho).move(caminho);
  await bucket().file(caminho).setMetadata({ cacheControl: CACHE_PUBLICO });
  return { ...foto, caminho };
}

const pastaCerta = (oc: Ocorrencia) => (oc.visivel ? 'publico/' : 'ocultas/');
export const temFotoForaDoLugar = (oc: Ocorrencia) => oc.fotos.some((f) => !f.caminho.startsWith(pastaCerta(oc)));

/**
 * Relato fora do ar leva as fotos para uma pasta fechada; de volta ao ar, elas voltam. Olha sempre o estado
 * atual: se alguém mudar de ideia no meio do caminho, a gravação feita aqui chama o gatilho de novo e ele acerta.
 */
export async function acertarFotos(cidadeId: string, ocorrenciaId: string): Promise<void> {
  const ref = refs.ocorrencia(cidadeId, ocorrenciaId);
  const oc = (await ref.get()).data();
  if (!oc) return;
  const pasta = pastaCerta(oc);
  const mudancas = new Map(
    oc.fotos.filter((f) => !f.caminho.startsWith(pasta)).map((f) => [f.caminho, f.caminho.replace(/^[^/]+\//, pasta)]),
  );
  if (!mudancas.size) return;
  for (const [de, para] of mudancas) {
    const arquivo = bucket().file(de);
    if ((await arquivo.exists())[0]) await arquivo.move(para); // já pode ter ido numa tentativa anterior
  }
  const existe = await db.runTransaction(async (tx) => {
    const atual = (await tx.get(ref)).data();
    if (atual) tx.update(ref, { fotos: atual.fotos.map((f) => ({ ...f, caminho: mudancas.get(f.caminho) ?? f.caminho })) });
    return Boolean(atual);
  });
  if (!existe) await apagarFotosDaOcorrencia(cidadeId, ocorrenciaId); // excluído no meio do caminho
}

export const apagarArquivo = (caminho: string) =>
  bucket().file(caminho).delete({ ignoreNotFound: true }).then(() => undefined);

export async function apagarFotosDaOcorrencia(cidadeId: string, ocorrenciaId: string): Promise<void> {
  await Promise.all(
    ['publico', 'pendentes', 'ocultas'].map((p) => bucket().deleteFiles({ prefix: `${p}/${cidadeId}/${ocorrenciaId}/` })),
  );
}
