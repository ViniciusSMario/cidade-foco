import { createHash, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { banco, pool } from '../../servidor/base/banco';
import { buscarOcorrencia, type Interna } from '../../servidor/base/ocorrencias';
import type { DetalheAdmin, FotoResposta, MapaCidade, ModerarEntrada, RegistrarEntrada, RegistrarResposta } from '../../shared/tipos';

export { banco };
export const SITE = `http://127.0.0.1:${process.env.PORT}`;
export const CENTRO = { lat: -21.6, lng: -46.89 };
export const SENHA = 'senha-dos-testes';

/** Cada arquivo de teste usa a própria cidade, para rodarem ao mesmo tempo. */
export async function criarCidade(id: string, extras: { ativa?: boolean; fotosExigemAprovacao?: boolean; relatosParaAvisar?: number } = {}, bairros = 14) {
  await banco.mudar(
    `INSERT INTO cidades (id, nome, uf, codigo_ibge, centro_lat, centro_lng, zoom, sul, oeste, norte, leste, categorias, ativa, fotos_exigem_aprovacao, relatos_para_avisar)
     VALUES (?)`,
    [[id, 'São José do Rio Pardo', 'SP', '3549706', CENTRO.lat, CENTRO.lng, 14, -21.7, -47.03, -21.48, -46.75,
      '["agua","energia","buracos","terrenos","lixo"]', extras.ativa ?? true, extras.fotosExigemAprovacao ?? true, extras.relatosParaAvisar ?? 1]],
  );
  await banco.mudar('INSERT INTO bairros (cidade_id, id, nome, lat, lng, tipo, ativo) VALUES ?', [
    Array.from({ length: bairros }, (_, i) => [id, `b${i}`, `Bairro ${i}`, CENTRO.lat + i * 0.002, CENTRO.lng, 'urbano', 1]),
  ]);
}

/** O que a pessoa lê na tela quando o servidor recusa. */
export class Recusa extends Error {
  constructor(readonly codigo: string, readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

/** Um navegador: guarda os cookies e manda os cabeçalhos que um navegador de verdade manda. */
export function navegador() {
  const cookies = new Map<string, string>();
  const pedir = async (caminho: string, opcoes: RequestInit & { headers?: Record<string, string> } = {}) => {
    const r = await fetch(SITE + caminho, {
      redirect: 'manual',
      ...opcoes,
      headers: { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...opcoes.headers },
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0].split('=');
      if (v) cookies.set(k, v);
      else cookies.delete(k);
    }
    return r;
  };
  const conferir = async <R>(r: Response): Promise<R> => {
    const corpo = (await r.json()) as R & { codigo?: string; mensagem?: string };
    if (!r.ok) throw new Recusa(corpo.codigo ?? '', r.status, corpo.mensagem ?? '');
    return corpo;
  };
  return {
    cookies,
    pedir,
    ler: async <R>(caminho: string) => conferir<R>(await pedir(caminho)),
    enviar: async <R>(acao: string, dados: object, cabecalhos: Record<string, string> = {}) =>
      conferir<R>(
        await pedir(`/api/${acao}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: SITE, 'sec-fetch-site': 'same-origin', ...cabecalhos },
          body: JSON.stringify(dados),
        }),
      ),
  };
}

const senhaGuardada = import('../../servidor/acoes/conta').then((m) => m.guardarSenha(SENHA));
export async function criarAdmin(papel: 'geral' | 'cidade', cidades: string[] = []) {
  const id = `adm-${randomUUID().slice(0, 12)}`;
  const email = `${id}@exemplo.test`;
  await banco.mudar('INSERT INTO administradores (id, nome, email, papel, cidades, senha, criado_em) VALUES (?)', [
    [id, 'Teste', email, papel, JSON.stringify(cidades), await senhaGuardada, Date.now()],
  ]);
  return { id, email };
}

/** Sem cabeçalho de rede, no teste cada pessoa faz as vezes de uma rede. */
export async function pessoa(cidadeId: string, admin?: { papel: 'geral' | 'cidade'; cidades: string[] }) {
  const n = navegador();
  let id = '';
  if (admin) {
    const a = await criarAdmin(admin.papel, admin.cidades);
    id = a.id;
    // Cada um de uma rede: o limite de tentativas de senha é por rede
    await n.enviar('entrar', { email: a.email, senha: SENHA }, { 'x-forwarded-for': `203.0.113.${1 + Math.floor(Math.random() * 250)}` });
  }
  const chamar = <R>(nome: string, dados: object = {}) => n.enviar<R>(nome, { cidadeId, ...dados });
  return {
    ...n,
    /** De quem administra. */
    id,
    /** O código do aparelho, como fica no banco. Só existe depois do primeiro envio. */
    uid: () => createHash('sha256').update(n.cookies.get('aparelho')!).digest('base64url').slice(0, 28),
    chamar,
    /** A mesma chamada, com o cabeçalho de rede que se quiser. */
    chamarDe: <R>(cabecalho: string, nome: string, dados: object) => n.enviar<R>(nome, { cidadeId, ...dados }, { 'x-forwarded-for': cabecalho }),
    // Mesmo formato que a tela envia: campos sem valor somem no JSON
    registrar: (e: Omit<RegistrarEntrada, 'cidadeId'>) =>
      chamar<RegistrarResposta>('registrarOcorrencia', { descricao: '', gravidade: undefined, situacoes: [], local: undefined, ehOutroProblema: false, ...e }),
    votar: (ocorrenciaId: string, voto: string) => chamar<{ status: string; faltam: number; votosResolvido: number; relatos: number }>('confirmarOcorrencia', { ocorrenciaId, voto }),
    denunciar: (ocorrenciaId: string) => chamar('denunciarOcorrencia', { ocorrenciaId, motivo: 'não existe' }),
    moderar: (ocorrenciaId: string, acao: ModerarEntrada['acao']) => chamar('moderarOcorrencia', { ocorrenciaId, acao }),
    enviarFoto: (ocorrenciaId: string, bytes: Buffer, depois?: boolean) => chamar<FotoResposta>('enviarFoto', { ocorrenciaId, jpeg: bytes.toString('base64'), depois }),
    mapa: () => n.ler<MapaCidade>(`/api/cidades/${cidadeId}/mapa`),
    detalheAdmin: (ocorrenciaId: string) => n.ler<DetalheAdmin>(`/api/painel/${cidadeId}/ocorrencia?id=${ocorrenciaId}`),
  };
}

export type Pessoa = Awaited<ReturnType<typeof pessoa>>;
export const erro = (codigo: string) => expect.objectContaining({ codigo });

/** Aparelho inventado, no formato que o navegador cria. */
export const aparelhoFalso = (nome: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${nome}-${randomUUID()}`,
  p256dh: 'B'.padEnd(87, 'A'),
  auth: 'A'.repeat(22),
});

export const ler = (cidadeId: string, id: string): Promise<Interna | undefined> => buscarOcorrencia(cidadeId, id);
export const fecharTudo = () => pool.end();

/** Os avisos saem depois da resposta: espera a condição, sem dormir um tempo fixo. */
export async function ate<T>(ler: () => Promise<T>, ok: (v: T) => boolean, ms = 15_000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await ler();
    if (ok(v) || Date.now() > fim) return v;
    await new Promise((r) => setTimeout(r, 40));
  }
}
