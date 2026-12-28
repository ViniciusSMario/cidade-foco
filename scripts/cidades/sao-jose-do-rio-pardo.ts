import type { Bairro, Cidade, Contato } from '../../shared/tipos';

/**
 * Fontes, em 28/12/2026:
 * - código e nome do município: IBGE; centro e limites: OpenStreetMap (ODbL);
 * - nomes dos bairros: cadastro de CEP dos Correios (cepsbrasil.com.br) e OpenStreetMap, conferidos por amostra no Google Maps;
 * - posição: o ponto mais próximo do conjunto das ruas de cada bairro, com o traçado do OpenStreetMap.
 *   Nada foi copiado do Google, cujos termos não permitem montar outro mapa com os dados dele.
 *
 * "Conjunto Habitacional" foi encurtado, para o bairro ficar na letra que o morador procura.
 *
 * - telefones: páginas da prefeitura (telefones úteis, ouvidoria, SAERP) e da CPFL. A cidade estuda conceder a água a uma
 *   empresa: se mudar, troque no painel, em Bairros.
 *
 * Ainda sem posição confiável (poucas ruas no OpenStreetMap). Cadastre no painel, em Bairros:
 * Boa Vista do Leste, Chácara de Recreio Santa Lourdes, Chácara de Recreio Santa Marta, Chácara Lasmar, Chácara
 * Universo, Condomínio Limoeiro, Condomínio Residencial Rio Pardo, Estância Macaúbas, Fartura, Jardim Cláudia,
 * Jardim das Acácias, Jardim das Hortências, João Minussi, José Maldonado Peres, Mantovani, Paula Lima, Pozzati,
 * Quinho Maldonado, Recanto da Espuma, Recanto Rio Pardo, Residencial Antônio Fernandes, Residencial Monte Carlo,
 * Walfrido Junqueira.
 */
export const id = 'sao-jose-do-rio-pardo';

export const cidade: Cidade = {
  nome: 'São José do Rio Pardo',
  uf: 'SP',
  codigoIbge: '3549706',
  centro: { lat: -21.5953, lng: -46.8925 },
  zoom: 14,
  limites: { sul: -21.708, oeste: -47.0378, norte: -21.484, leste: -46.757 },
  categorias: ['agua', 'energia', 'buracos', 'terrenos', 'lixo'],
  ativa: true,
  fotosExigemAprovacao: true,
  relatosParaAvisar: 2,
};

export const contatos: Contato[] = [
  { nome: 'SAERP, plantão', telefone: '(19) 3682-9370', sobre: 'Falta de água e vazamentos', categorias: ['agua'] },
  { nome: 'CPFL Santa Cruz', telefone: '0800 772 2196', sobre: 'Falta de energia', categorias: ['energia'] },
  {
    nome: 'Ouvidoria da prefeitura',
    telefone: '(19) 3682-7803',
    sobre: 'Telefone e WhatsApp. Segunda a sexta, das 8h às 12h e das 13h às 17h',
    categorias: ['buracos', 'terrenos', 'lixo'],
  },
  { nome: 'Planejamento, Obras e Serviços', telefone: '(19) 3682-7846', sobre: 'Setor da prefeitura', categorias: ['buracos'] },
];

const b = (nome: string, lat: number, lng: number, tipo: Bairro['tipo'] = 'urbano'): Bairro => ({
  nome,
  centro: { lat, lng },
  tipo,
  ativo: true,
});

export const bairros: Bairro[] = [
  b('Alto da Serra', -21.59561, -46.87457),
  b('Altos do Jardim Santa Tereza', -21.60163, -46.88004),
  b('Bonsucesso', -21.59297, -46.87668),
  b('Buenos Aires', -21.60585, -46.91098),
  b('Capitão Alexandre Luís de Mello', -21.61325, -46.89616),
  b('Carlos Cassucci', -21.60931, -46.93257),
  b('Centro', -21.60039, -46.89103),
  b('Chácara de Recreio São Pedro', -21.59349, -46.85174),
  b('Colina Verde I', -21.57772, -46.90877),
  b('Colina Verde II', -21.57786, -46.91143),
  b('Colinas de São José', -21.60826, -46.90444),
  b('Condomínio Residencial São José', -21.5802, -46.90946),
  b('Conjunto Buenos Aires', -21.60914, -46.91573),
  b('Conjunto Rio Pardo I', -21.59546, -46.90199),
  b('Conjunto Rio Pardo II', -21.59471, -46.90258),
  b('Dionysio Guedes Barretto', -21.58725, -46.9163),
  b('Distrito Industrial Vinício Spessotto', -21.60609, -46.91977),
  b('Eduardo Cassucci', -21.6105, -46.92836),
  b('Jardim Aeroporto', -21.60565, -46.88982),
  b('Jardim Algenor Taddei', -21.60608, -46.88706),
  b('Jardim Bela Vista', -21.5907, -46.88414),
  b('Jardim Eunice', -21.60575, -46.90388),
  b('Jardim Luciana', -21.6015, -46.88393),
  b('Jardim Luciana II', -21.59089, -46.89841),
  b('Jardim Margarida', -21.59624, -46.87499),
  b('Jardim Mercedes', -21.58961, -46.91579),
  b('Jardim Nova Belmonte', -21.6076, -46.89858),
  b('Jardim Santa Marina', -21.59769, -46.90106),
  b('Jardim Santa Tereza', -21.60375, -46.88476),
  b('Jardim Santos Dumont', -21.61046, -46.89112),
  b('Jardim São Bento', -21.5808, -46.91158),
  b('Jardim São José', -21.58578, -46.88074),
  b('Jardim São Roque', -21.59882, -46.87916),
  b('Jardim Zaira Zonta Merli', -21.60524, -46.92598),
  b('João de Souza', -21.59191, -46.89253),
  b('Maria Boaro Gonçalves', -21.61242, -46.91264),
  b('Maria da Silva Maldonado', -21.61627, -46.9033),
  b('Natal Merli', -21.58049, -46.90608),
  b('Natal Merli II', -21.58001, -46.90436),
  b('Nova Esperança', -21.58247, -46.90913),
  b('Otto Bittencourt', -21.58674, -46.88332),
  b('Parque Beira Rio', -21.59795, -46.90516),
  b('Parque José Tobias de Avelino', -21.59085, -46.89019),
  b('Parque Novo Mundo', -21.59168, -46.90315),
  b('Parque Residencial Dr. Domingos de Sylos', -21.62329, -46.89222),
  b('Parque Residencial Dr. João Oliveira Machado', -21.60317, -46.90328),
  b('Parque São Domingos', -21.58685, -46.87682),
  b('Portal Buenos Aires', -21.60372, -46.90658),
  b('Portal da Boa Vista', -21.60384, -46.87953),
  b('Portal dos Ipês I', -21.61463, -46.90869),
  b('Portal dos Ipês II', -21.61225, -46.90932),
  b('Professor Rehder', -21.61148, -46.93395),
  b('Residencial Alto do São Domingos', -21.58932, -46.87744),
  b('Residencial Chico Xavier', -21.61205, -46.92428),
  b('Residencial dos Lagos', -21.60989, -46.88419),
  b('Residencial Macaúbas', -21.61699, -46.88612),
  b('Residencial Mano Merli', -21.57927, -46.90031),
  b('Residencial Pôr do Sol', -21.5998, -46.91326),
  b('Residencial Villa do Sol', -21.60051, -46.91878),
  b('Santa Delfina', -21.58277, -46.91081),
  b('Santa Luzia', -21.59202, -46.86514),
  b('Santo Antônio', -21.59253, -46.90179),
  b('Vale do Redentor I', -21.58623, -46.90444),
  b('Vale do Redentor II', -21.58443, -46.90511),
  b('Vale do Redentor III', -21.58454, -46.90987),
  b('Vale do Redentor IV', -21.58727, -46.90719),
  b('Vila Antônio Maschietto Filho', -21.60168, -46.89926),
  b('Vila Bela Vista', -21.60936, -46.89274),
  b('Vila Brasil', -21.60761, -46.89656),
  b('Vila do Servidor', -21.60657, -46.92944),
  b('Vila dos Comerciários', -21.60901, -46.90969),
  b('Vila Formosa', -21.5875, -46.88619),
  b('Vila Marques-Sarchi', -21.59041, -46.88821),
  b('Vila Pereira', -21.59388, -46.88058),
  b('Vila Verde', -21.61017, -46.90704),

  // Zona rural
  b('Cachoeirinha da Boa Vista', -21.64128, -46.77641, 'rural'),
  b('Pessegueiro', -21.56909, -46.96424, 'rural'),
  b('Sítio Novo', -21.63676, -46.95121, 'rural'),
  b('Venerando', -21.52106, -46.90613, 'rural'),
  b('Vila Costina', -21.68485, -46.93293, 'rural'),
];
