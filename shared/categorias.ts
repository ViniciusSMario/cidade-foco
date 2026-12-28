export const CATEGORIAS_IDS = ['agua', 'energia', 'buracos', 'terrenos', 'lixo'] as const;
export type CategoriaId = (typeof CATEGORIAS_IDS)[number];

/**
 * interrupcao: serviço que cai e volta (água, energia). Vale para o bairro inteiro,
 *              então a posição guardada é sempre a do bairro, nunca a da casa.
 * local:       problema num ponto da rua (buraco, terreno, lixo). Guarda um ponto aproximado.
 */
export type ModoCategoria = 'interrupcao' | 'local';

export interface DefinicaoCategoria {
  id: CategoriaId;
  modo: ModoCategoria;
  nome: string;
  /** Como o problema aparece em títulos: "Falta de água no Centro". */
  problema: string;
  cor: string;
  ordem: number;
  acaoRelatar: string;
  acaoResolvido: string;
  rotuloResolvida: string;
  /** O que o sistema pergunta, depois de um tempo, a quem relatou. */
  pergunta: string;
  /** Horas sem relato novo até a primeira pergunta. Sem resposta, a espera dobra a cada vez. */
  perguntarAposH: number;
  aceitaFoto: boolean;
  /** Distância em que dois relatos são tratados como o mesmo problema. */
  raioDuplicataM: number;
  /** Sem novos relatos por esse tempo, a ocorrência é encerrada (não "resolvida"). */
  horasSemRelato: number;
}

export const CATEGORIAS: Record<CategoriaId, DefinicaoCategoria> = {
  agua: {
    id: 'agua',
    modo: 'interrupcao',
    nome: 'Água',
    problema: 'Falta de água',
    cor: '#1F6FD0',
    ordem: 1,
    acaoRelatar: 'Estou sem água',
    acaoResolvido: 'A água voltou',
    rotuloResolvida: 'A água voltou',
    pergunta: 'A água já voltou?',
    perguntarAposH: 6,
    aceitaFoto: false,
    raioDuplicataM: 0,
    horasSemRelato: 24,
  },
  energia: {
    id: 'energia',
    modo: 'interrupcao',
    nome: 'Energia',
    problema: 'Falta de energia',
    cor: '#E07010',
    ordem: 2,
    acaoRelatar: 'Estou sem energia',
    acaoResolvido: 'A energia voltou',
    rotuloResolvida: 'A energia voltou',
    pergunta: 'A energia já voltou?',
    perguntarAposH: 3,
    aceitaFoto: false,
    raioDuplicataM: 0,
    horasSemRelato: 24,
  },
  buracos: {
    id: 'buracos',
    modo: 'local',
    nome: 'Buracos',
    problema: 'Buraco na via',
    cor: '#7B3F8C',
    ordem: 3,
    acaoRelatar: 'O buraco continua lá',
    acaoResolvido: 'Já foi consertado',
    rotuloResolvida: 'Consertado',
    pergunta: 'O buraco já foi consertado?',
    perguntarAposH: 24 * 15,
    aceitaFoto: true,
    raioDuplicataM: 25,
    horasSemRelato: 24 * 120,
  },
  terrenos: {
    id: 'terrenos',
    modo: 'local',
    nome: 'Terrenos baldios',
    problema: 'Terreno baldio',
    cor: '#1F6B3A',
    ordem: 4,
    acaoRelatar: 'Continua do mesmo jeito',
    acaoResolvido: 'Já foi limpo',
    rotuloResolvida: 'Terreno limpo',
    pergunta: 'O terreno já foi limpo?',
    perguntarAposH: 24 * 30,
    aceitaFoto: true,
    raioDuplicataM: 40,
    horasSemRelato: 24 * 120,
  },
  // Na rua, calçada ou praça. Lixo dentro de um terreno é uma situação de "terrenos".
  lixo: {
    id: 'lixo',
    modo: 'local',
    nome: 'Lixo acumulado',
    problema: 'Lixo acumulado',
    cor: '#D43D86',
    ordem: 5,
    acaoRelatar: 'O lixo continua lá',
    acaoResolvido: 'Já foi recolhido',
    rotuloResolvida: 'Lixo recolhido',
    pergunta: 'O lixo já foi recolhido?',
    perguntarAposH: 24 * 3,
    aceitaFoto: true,
    raioDuplicataM: 30,
    horasSemRelato: 24 * 30,
  },
};

export const LISTA_CATEGORIAS = CATEGORIAS_IDS.map((id) => CATEGORIAS[id]);

export const GRAVIDADES = ['leve', 'moderada', 'grave'] as const;
export type Gravidade = (typeof GRAVIDADES)[number];
export const ROTULO_GRAVIDADE: Record<Gravidade, { nome: string; ajuda: string }> = {
  leve: { nome: 'Leve', ajuda: 'Incomoda, mas dá para desviar' },
  moderada: { nome: 'Moderada', ajuda: 'Obriga a frear ou pode danificar o carro' },
  grave: { nome: 'Grave', ajuda: 'Risco de acidente' },
};

export const SITUACOES_TERRENO = ['mato_alto', 'lixo', 'entulho', 'abandono', 'dengue'] as const;
export type SituacaoTerreno = (typeof SITUACOES_TERRENO)[number];
export const ROTULO_SITUACAO: Record<SituacaoTerreno, string> = {
  mato_alto: 'Mato alto',
  lixo: 'Lixo',
  entulho: 'Entulho',
  abandono: 'Abandono',
  dengue: 'Possível foco de dengue',
};

export const ehCategoria = (v: unknown): v is CategoriaId =>
  typeof v === 'string' && (CATEGORIAS_IDS as readonly string[]).includes(v);
