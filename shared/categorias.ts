export const CATEGORIAS_IDS = ['agua', 'energia', 'buracos', 'terrenos', 'lixo'] as const;
export type CategoriaId = (typeof CATEGORIAS_IDS)[number];

/**
 * interrupcao: serviço que cai e volta (água, energia). Vale para o bairro inteiro,
 *              então a posição guardada é sempre a do bairro, nunca a da casa.
 *              A exceção é um lugar público só, como a praça: aí vale o ponto (ver noPonto).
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
  /** Distância em que dois relatos são tratados como o mesmo problema. */
  raioDuplicataM: number;
  /** Sem novos relatos por esse tempo, a ocorrência é encerrada (não "resolvida"). */
  horasSemRelato: number;
  /** Só em "interrupcao": o que muda quando falta em um lugar só (a praça, um poste), e não no bairro. */
  noPonto?: Partial<DefinicaoCategoria> & { relatar: string; exemplo: string };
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
    raioDuplicataM: 0,
    horasSemRelato: 24,
    noPonto: {
      relatar: 'Um lugar está sem água',
      exemplo: 'Praça, escola ou outro lugar público',
      problema: 'Ponto sem água',
      acaoRelatar: 'Continua sem água',
      perguntarAposH: 24,
      raioDuplicataM: 40,
      horasSemRelato: 24 * 15,
    },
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
    raioDuplicataM: 0,
    horasSemRelato: 24,
    noPonto: {
      relatar: 'Um lugar está sem energia',
      exemplo: 'Praça, poste apagado ou outro lugar público',
      problema: 'Ponto sem energia',
      acaoRelatar: 'Continua sem energia',
      perguntarAposH: 24,
      raioDuplicataM: 25,
      horasSemRelato: 24 * 15,
    },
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
    raioDuplicataM: 30,
    horasSemRelato: 24 * 30,
  },
};

export const LISTA_CATEGORIAS = CATEGORIAS_IDS.map((id) => CATEGORIAS[id]);

/** Água e energia em um ponto só seguem as regras de um buraco: posição exata, fotos e prazos mais longos. */
const PONTUAIS = Object.fromEntries(
  LISTA_CATEGORIAS.map((c) => [c.id, c.noPonto ? { ...c, ...c.noPonto, modo: 'local' } : c]),
) as Record<CategoriaId, DefinicaoCategoria>;

/** As regras e os textos de um relato. Use esta, e não CATEGORIAS, sempre que houver um relato na mão. */
export const definicao = (o: { categoria: CategoriaId; noPonto: boolean }): DefinicaoCategoria =>
  (o.noPonto ? PONTUAIS : CATEGORIAS)[o.categoria];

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
