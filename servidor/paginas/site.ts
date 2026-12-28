import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import type { Request, Response } from 'express';

const COMPRIMIR = {
  br: (b: Buffer) => promisify(brotliCompress)(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: (b: Buffer) => promisify(gzip)(b),
};

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

export interface Pronto {
  corpo: Buffer;
  etag: string;
  tipo: string;
  /** O mesmo corpo comprimido, guardado na primeira vez que alguém pede. */
  menor?: Partial<Record<keyof typeof COMPRIMIR, Buffer>>;
}
export const resumoCurto = (b: Buffer) => createHash('sha256').update(b).digest('base64url').slice(0, 20);

/** Responde com compressão e sem repetir o que o navegador já tem. */
export async function enviarPronto(req: Request, res: Response, p: Pronto, cache: string): Promise<void> {
  res.set({ 'Cache-Control': cache, ETag: `W/"${p.etag}"`, Vary: 'Accept-Encoding' });
  // Só o miolo: servidores no caminho às vezes acrescentam um sufixo ao ETag
  if (req.get('if-none-match')?.includes(p.etag)) return void res.status(304).end();
  res.set('Content-Type', p.tipo);
  const como = (['br', 'gzip'] as const).find((c) => (req.get('accept-encoding') ?? '').includes(c));
  if (!como || p.corpo.length <= 1024 || !/^text|json|javascript|svg/.test(p.tipo)) return void res.end(p.corpo);
  p.menor ??= {};
  res.set('Content-Encoding', como).end((p.menor[como] ??= await COMPRIMIR[como](p.corpo)));
}

/** Os arquivos do site, lidos uma vez. Só existe o que está nesta lista: não há como pedir um arquivo de fora da pasta. */
export function carregarSite(pasta: string): Map<string, Pronto> {
  const site = new Map<string, Pronto>();
  if (!existsSync(pasta)) return site;
  for (const f of readdirSync(pasta, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const inteiro = join(f.parentPath, f.name);
    const corpo = readFileSync(inteiro);
    site.set(inteiro.slice(pasta.length).replaceAll('\\', '/'), {
      corpo, etag: resumoCurto(corpo), tipo: TIPOS[extname(f.name)] ?? 'application/octet-stream',
    });
  }
  return site;
}

export const cacheDoArquivo = (url: string) =>
  url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : /\.(html|js|webmanifest)$/.test(url) ? 'no-cache' : 'public, max-age=3600';
