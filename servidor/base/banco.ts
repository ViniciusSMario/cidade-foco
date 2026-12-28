import mysql, { type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { config } from './config';

/**
 * MySQL ou MariaDB. As horas são guardadas em milissegundos (BIGINT) e as listas em texto JSON, porque os dois
 * bancos tratam os tipos DATETIME e JSON de jeitos diferentes.
 */
export const pool = mysql.createPool({
  ...config.banco,
  charset: 'utf8mb4',
  connectionLimit: 10,
  decimalNumbers: true,
  // Um objeto vindo de fora nunca vira pedaço de comando SQL
  stringifyObjects: true,
});

export interface Conexao {
  linhas<T>(sql: string, valores?: unknown[]): Promise<T[]>;
  uma<T>(sql: string, valores?: unknown[]): Promise<T | undefined>;
  /** Devolve quantas linhas foram atingidas. */
  mudar(sql: string, valores?: unknown[]): Promise<number>;
}

type Bruta = Pick<PoolConnection, 'query'>;

/**
 * Dois pedidos mexeram na mesma linha: espera longa demais (1205), deadlock (1213) e, só no MariaDB 11.6 ou mais novo,
 * linha mudada depois de lida (1020). O banco desfaz a transação e basta repetir.
 */
const IMPASSE = [1205, 1213, 1020];
const ehImpasse = (e: unknown) => IMPASSE.includes((e as { errno?: number }).errno ?? 0);

export async function repetir<T>(f: () => Promise<T>): Promise<T> {
  for (let vez = 1; ; vez++) {
    try {
      return await f();
    } catch (e) {
      if (vez >= 6 || !ehImpasse(e)) throw e;
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * vez));
    }
  }
}

const envolver = (c: Bruta): Conexao => ({
  async linhas<T>(sql: string, valores: unknown[] = []) {
    return (await c.query<RowDataPacket[]>(sql, valores))[0] as T[];
  },
  async uma<T>(sql: string, valores: unknown[] = []) {
    return (await c.query<RowDataPacket[]>(sql, valores))[0][0] as T | undefined;
  },
  async mudar(sql: string, valores: unknown[] = []) {
    return (await c.query<ResultSetHeader>(sql, valores))[0].affectedRows;
  },
});

const solta = envolver(pool);
export const banco: Conexao = { ...solta, mudar: (sql, valores) => repetir(() => solta.mudar(sql, valores)) };

/** Tudo ou nada. Pode rodar mais de uma vez: dentro dela, só banco, sem avisos nem arquivos. */
export const transacao = <T>(f: (tx: Conexao) => Promise<T>): Promise<T> =>
  repetir(async () => {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      const r = await f(envolver(c));
      await c.commit();
      return r;
    } catch (e) {
      await c.rollback().catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  });

export const lista = <T>(texto: string): T[] => JSON.parse(texto) as T[];
