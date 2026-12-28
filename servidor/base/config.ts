import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A pasta do projeto, rodando direto do código ou do arquivo já montado. */
export const RAIZ = (() => {
  let pasta = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(pasta, 'package.json')) && dirname(pasta) !== pasta) pasta = dirname(pasta);
  return pasta;
})();

const env = process.env;

/**
 * mysql://usuario:senha@servidor:porta/banco, do jeito que a Hostinger cria sozinha. Lido na mão porque a senha pode vir
 * com caracteres que o leitor de endereços recusa.
 */
export function lerEnderecoDoBanco(endereco: string) {
  const [, user, password, host, port, database] = /^mysql:\/\/([^:@/]+):(.*)@([^@/:]+)(?::(\d+))?\/([^/?]+)/.exec(endereco) ?? [];
  if (!database) return null;
  const abrir = (t: string) => {
    try {
      return decodeURIComponent(t);
    } catch {
      return t; // senha com um % que não é código
    }
  };
  // "localhost" pode virar o endereço IPv6, que o MySQL da hospedagem recusa
  return { host: host === 'localhost' ? '127.0.0.1' : host, port: Number(port || 3306), user: abrir(user), password: abrir(password), database: abrir(database) };
}

/** Sem nada configurado vale "producao": esquecer a variável no servidor nunca afrouxa a segurança. */
export const AMBIENTE = env.AMBIENTE === 'desenvolvimento' || env.AMBIENTE === 'teste' ? env.AMBIENTE : 'producao';
export const EM_PRODUCAO = AMBIENTE === 'producao';

export const config = {
  /** A hospedagem pode mandar um número ou o caminho de um soquete. */
  porta: env.PORT || '3000',
  /** Nunca vem do cabeçalho da requisição, para ninguém desviar o endereço. */
  urlPublica: (env.URL_PUBLICA || 'https://cidadeinfoco.online').replace(/\/+$/, ''),
  banco: lerEnderecoDoBanco(env.DATABASE_URL || '') ?? {
    host: env.BANCO_SERVIDOR || '127.0.0.1',
    port: Number(env.BANCO_PORTA || 3306),
    user: env.BANCO_USUARIO || 'root',
    password: env.BANCO_SENHA || '',
    database: env.BANCO_NOME || 'cidade_infoco',
  },
  /** O site já montado. */
  pastaSite: env.PASTA_SITE || join(RAIZ, 'dist'),
  /** Fora da pasta do site, que a hospedagem troca inteira a cada publicação. */
  pastaFotos: env.PASTA_FOTOS || join(homedir(), 'cidade-infoco-fotos'),
  /** Autoriza criar (ou recuperar) o acesso geral ao painel. Quem controla a hospedagem controla o site. */
  chaveInstalacao: env.CHAVE_INSTALACAO || '',
  /** Fora de produção, os avisos são registrados e não saem. */
  avisosSimulados: !EM_PRODUCAO,
};
