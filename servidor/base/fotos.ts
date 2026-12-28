import { randomUUID } from 'node:crypto';
import { mkdir, rm, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { LADO_FOTO, MAX_BYTES_FOTO } from '@shared/regras';
import type { Foto } from '@shared/tipos';
import { config } from './config';
import { registrar } from './erro';

// A hospedagem é dividida com outros sites: uma imagem por vez em cada tarefa
sharp.concurrency(1);
sharp.cache(false);

const ehJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
/** {relato}/{código}.jpg. Nada fora deste formato chega ao disco. */
export const CAMINHO_FOTO = /^[A-Za-z0-9_-]{6,40}\/[0-9a-f-]{36}\.jpg$/;
export function arquivoDaFoto(caminho: string): string {
  if (!CAMINHO_FOTO.test(caminho)) throw new Error('Caminho de foto inválido');
  return join(config.pastaFotos, caminho);
}

/**
 * Refaz a imagem do zero: gira conforme a câmera, reduz e descarta todos os metadados
 * (o GPS da foto denunciaria a casa de quem tirou). O original não é guardado.
 */
export async function guardarFoto(bytes: Buffer, ocorrenciaId: string): Promise<Foto | null> {
  if (bytes.length > MAX_BYTES_FOTO || !ehJpeg(bytes)) return null;
  let imagem;
  try {
    imagem = await sharp(bytes, { limitInputPixels: LADO_FOTO * LADO_FOTO, failOn: 'error' })
      .rotate()
      .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch (erro) {
    registrar('warn', 'Foto recusada', { ocorrenciaId, erro: String(erro) });
    return null;
  }
  const caminho = `${ocorrenciaId}/${randomUUID()}.jpg`;
  const arquivo = arquivoDaFoto(caminho);
  await mkdir(dirname(arquivo), { recursive: true });
  // Só aparece com o nome certo depois de inteira
  await writeFile(`${arquivo}.parte`, imagem.data);
  await rename(`${arquivo}.parte`, arquivo);
  return { caminho, largura: imagem.info.width, altura: imagem.info.height };
}

export const apagarArquivo = (caminho: string) => rm(arquivoDaFoto(caminho), { force: true });
export async function apagarFotosDaOcorrencia(id: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new Error('Ocorrência inválida');
  await rm(join(config.pastaFotos, id), { recursive: true, force: true });
}
