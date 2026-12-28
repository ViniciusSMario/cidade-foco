import { BlockList, isIP } from 'node:net';

/** Endereços que nunca são de um morador: rede interna e os servidores de entrada do Google. */
const internos = new BlockList();
for (const [base, prefixo] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['35.191.0.0', 16], ['130.211.0.0', 22],
] as const) internos.addSubnet(base, prefixo, 'ipv4');
for (const [base, prefixo] of [['::', 127], ['fc00::', 7], ['fe80::', 10]] as const) internos.addSubnet(base, prefixo, 'ipv6');

/** Em IPv6 cada casa recebe um bloco inteiro e troca de endereço à vontade. Vale o bloco /56. */
function blocoIPv6(ip: string): string {
  const [inicio, fim] = ip.replace(/[\d.]+\.[\d.]+$/, '0:0').split('::').map((p) => (p ? p.split(':') : []));
  const grupos = fim ? [...inicio, ...Array<string>(8 - inicio.length - fim.length).fill('0'), ...fim] : inicio;
  const [a, b, c, d] = grupos.map((g) => parseInt(g, 16));
  return [a, b, c, d >> 8].map((n) => n.toString(16)).join(':');
}

/**
 * De que rede veio o pedido, pelo cabeçalho X-Forwarded-For. Quem chama pode escrever ali o que quiser, mas o
 * Google acrescenta o endereço verdadeiro no fim. Por isso a leitura é de trás para a frente, e `req.ip`,
 * que pega o primeiro, não serve.
 */
export function redeDoCabecalho(cabecalho: string): string | null {
  for (const bruto of cabecalho.split(',').reverse()) {
    const ip = bruto.trim().replace(/^::ffff:(?=\d+\.)/i, '');
    const versao = isIP(ip);
    if (!versao) return null; // depois de algo que não é endereço, nada à esquerda é confiável
    if (internos.check(ip, versao === 6 ? 'ipv6' : 'ipv4')) continue;
    return versao === 6 ? blocoIPv6(ip) : ip;
  }
  return null;
}
