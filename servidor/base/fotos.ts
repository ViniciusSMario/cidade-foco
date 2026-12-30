import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { LADO_FOTO, LADO_FOTO_PEQUENA, MAX_BYTES_FOTO } from '@shared/regras';
import { caminhoPequena } from '@shared/texto';
import type { Foto } from '@shared/tipos';
import { config } from './config';
import { registrar } from './erro';

// A hospedagem é dividida com outros sites: uma imagem por vez em cada tarefa
sharp.concurrency(1);
sharp.cache(false);

const ehJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
/** {relato}/{código}.webp, e as antigas em .jpg. Nada fora deste formato chega ao disco. */
export const CAMINHO_FOTO = /^[A-Za-z0-9_-]{6,40}\/[0-9a-f-]{36}\.(?:webp|jpg)$/;
export function arquivoDaFoto(caminho: string): string {
  if (!CAMINHO_FOTO.test(caminho)) throw new Error('Caminho de foto inválido');
  return join(config.pastaFotos, caminho);
}
const arquivoDaPequena = (caminho: string) => caminhoPequena(arquivoDaFoto(caminho));

/** O arquivo a mostrar. A cópia pequena não existe para fotos antigas: vale a inteira. */
export async function arquivoParaMostrar(caminho: string, pequena: boolean): Promise<string> {
  const inteira = arquivoDaFoto(caminho);
  if (!pequena) return inteira;
  const p = arquivoDaPequena(caminho);
  return access(p).then(() => p, () => inteira);
}

async function gravar(arquivo: string, dados: Buffer): Promise<void> {
  // Só aparece com o nome certo depois de inteira
  await writeFile(`${arquivo}.parte`, dados);
  await rename(`${arquivo}.parte`, arquivo);
}

/**
 * Refaz a imagem do zero: gira conforme a câmera, reduz e descarta todos os metadados
 * (o GPS da foto denunciaria a casa de quem tirou). O original não é guardado.
 *
 * WebP: medido em 29/12/2026, fica uns 20% menor que o JPEG anterior (1400 px, qualidade 78), com mais resolução e mais
 * perto do original. O AVIF seria menor ainda, mas não abre em iPhones com iOS 15.
 */
export async function guardarFoto(bytes: Buffer, ocorrenciaId: string): Promise<Omit<Foto, 'depois'> | null> {
  if (bytes.length > MAX_BYTES_FOTO || !ehJpeg(bytes)) return null;
  let imagem;
  let pequena;
  try {
    const original = sharp(bytes, { limitInputPixels: LADO_FOTO * LADO_FOTO, failOn: 'error' }).rotate();
    imagem = await original.clone().resize({ width: LADO_FOTO, height: LADO_FOTO, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78, effort: 5 }).toBuffer({ resolveWithObject: true });
    pequena = await original
      .clone()
      .resize({ width: LADO_FOTO_PEQUENA, height: LADO_FOTO_PEQUENA, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 76, effort: 5 })
      .toBuffer();
  } catch (erro) {
    registrar('warn', 'Foto recusada', { ocorrenciaId, erro: String(erro) });
    return null;
  }
  const caminho = `${ocorrenciaId}/${randomUUID()}.webp`;
  const arquivo = arquivoDaFoto(caminho);
  await mkdir(dirname(arquivo), { recursive: true });
  await gravar(arquivo, imagem.data);
  await gravar(arquivoDaPequena(caminho), pequena);
  return { caminho, largura: imagem.info.width, altura: imagem.info.height };
}

export const apagarArquivo = (caminho: string) => Promise.all([arquivoDaFoto(caminho), arquivoDaPequena(caminho)].map((a) => rm(a, { force: true })));
export async function apagarFotosDaOcorrencia(id: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new Error('Ocorrência inválida');
  await rm(join(config.pastaFotos, id), { recursive: true, force: true });
}
