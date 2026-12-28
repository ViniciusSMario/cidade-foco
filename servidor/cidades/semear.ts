import { gerarSlug } from '@shared/texto';
import { banco, transacao } from '../base/banco';
import * as saoJose from './sao-jose-do-rio-pardo';

/** Banco vazio recebe a primeira cidade. Depois disso nunca mais mexe: vale o que está no painel. */
export async function semear(): Promise<boolean> {
  if (await banco.uma('SELECT id FROM cidades LIMIT 1')) return false;
  const { id, cidade: c, bairros, contatos } = saoJose;
  await transacao(async (tx) => {
    const nova = await tx.mudar(
      `INSERT IGNORE INTO cidades (id, nome, uf, codigo_ibge, centro_lat, centro_lng, zoom, sul, oeste, norte, leste, categorias, ativa,
         fotos_exigem_aprovacao, relatos_para_avisar, email_contato) VALUES (?)`,
      [[id, c.nome, c.uf, c.codigoIbge, c.centro.lat, c.centro.lng, c.zoom, c.limites.sul, c.limites.oeste, c.limites.norte, c.limites.leste,
        JSON.stringify(c.categorias), c.ativa, c.fotosExigemAprovacao, c.relatosParaAvisar, '']],
    );
    if (!nova) return;
    await tx.mudar('INSERT INTO bairros (cidade_id, id, nome, lat, lng, tipo, ativo) VALUES ?', [
      bairros.map((b) => [id, gerarSlug(b.nome), b.nome, b.centro.lat, b.centro.lng, b.tipo, b.ativo]),
    ]);
    await tx.mudar('INSERT INTO contatos (cidade_id, id, nome, telefone, sobre, categorias) VALUES ?', [
      contatos.map((t) => [id, gerarSlug(t.nome), t.nome, t.telefone, t.sobre, JSON.stringify(t.categorias)]),
    ]);
  });
  return true;
}
