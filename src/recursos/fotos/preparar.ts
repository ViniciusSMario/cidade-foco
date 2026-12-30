import { LADO_FOTO } from '@shared/regras';
import { Recusa, mensagemErro } from '@/servidor/pedir';

/** Reduz no aparelho para gastar menos internet. Redesenhar também descarta o GPS da foto. O servidor faz a versão final. */
export async function reduzir(arquivo: File): Promise<Blob> {
  const img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('Não foi possível abrir esta imagem. Use uma foto JPG ou PNG.');
  });
  const escala = Math.min(1, LADO_FOTO / Math.max(img.width, img.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(img.width * escala);
  tela.height = Math.round(img.height * escala);
  const pincel = tela.getContext('2d')!;
  pincel.imageSmoothingQuality = 'high'; // o padrão serrilha ao reduzir muito
  pincel.drawImage(img, 0, 0, tela.width, tela.height);
  img.close();
  return new Promise((ok, falha) =>
    tela.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível preparar a foto.'))), 'image/jpeg', 0.88),
  );
}

const emBase64 = (foto: Blob): Promise<string> =>
  new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(',')[1]); // tira o "data:image/jpeg;base64,"
    leitor.onerror = () => falha(new Error('Não foi possível preparar a foto.'));
    leitor.readAsDataURL(foto);
  });

/** Envia todas e conta as que falharam, com o motivo de uma delas. */
export async function enviarFotos(fotos: Blob[], enviar: (jpeg: string) => Promise<unknown>): Promise<{ falhas: number; motivo: string }> {
  const envios = await Promise.allSettled(
    fotos.map(async (f) => {
      const jpeg = await emBase64(f);
      return enviar(jpeg).catch((e: unknown) => {
        if (e instanceof Recusa && e.http < 500) throw e;
        // Na rua a internet oscila: tenta mais uma vez antes de desistir
        return new Promise((ok) => setTimeout(ok, 3000)).then(() => enviar(jpeg));
      });
    }),
  );
  const falhas = envios.filter((x) => x.status === 'rejected');
  return { falhas: falhas.length, motivo: falhas.length ? mensagemErro(falhas[0].reason) : '' };
}

export const fraseFotosEnviadas = (n: number, emAnalise: boolean) =>
  n > 1
    ? emAnalise ? 'Fotos recebidas. Elas aparecem depois da análise.' : 'Fotos publicadas.'
    : emAnalise ? 'Foto recebida. Ela aparece depois da análise.' : 'Foto publicada.';
