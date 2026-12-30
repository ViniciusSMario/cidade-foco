import { CATEGORIAS, type CategoriaId } from '@shared/categorias';
import { ICONES } from '@shared/icones';
import { CAIXA_SIMBOLO, CORES, nomeEmLinha, simboloSimples } from '@shared/marca';
import { FORMATOS, limitesDoPeriodo, noDiaHora, nomeDoPeriodo, type Balanco, type Formato, type Relatorio, type TipoPeriodo } from '@shared/relatorio';
import type { Cidade } from '@shared/tipos';
import { config } from '../base/config';
import { caber, escapar } from './desenho';

const TINTA = CORES.marinho;
const L = 1080;
const MARGEM = 90;
const UTIL = L - 2 * MARGEM;
const MAX_BAIRROS = 5;
/** Menos espaço que isto entre as partes, e um bairro a menos entra na lista. */
const VAO_MINIMO = 38;
const TITULOS: Record<TipoPeriodo, string> = { semana: 'Balanço da semana', quinzena: 'Balanço da quinzena', mes: 'Balanço do mês' };

const numero = (n: number) => n.toLocaleString('pt-BR');
const texto = (t: string, x: number, y: number, tamanho: number, o: { peso?: number; cor?: string; lado?: 'start' | 'middle' | 'end' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${tamanho}" font-weight="${o.peso ?? 600}" fill="${o.cor ?? TINTA}" text-anchor="${o.lado ?? 'middle'}">${escapar(t)}</text>`;

const losango = (c: CategoriaId, x: number, y: number, lado: number) =>
  `<g transform="translate(${x - lado / 2} ${y}) scale(${lado / 40})"><rect x="5.850" y="5.850" width="28.300" height="28.300" rx="5" transform="rotate(45 20 20)" fill="${CATEGORIAS[c].cor}"/><g transform="translate(10 10) scale(.8333)" color="#FFFFFF">${ICONES[c]}</g></g>`;

/** Uma parte da imagem: a altura que ocupa e o desenho, a partir do topo dela. */
interface Bloco {
  altura: number;
  desenho: string;
}

function numeros(b: Balanco): Bloco {
  const itens: [number, string][] = [
    [b.registrados, b.registrados === 1 ? 'registrado' : 'registrados'],
    [b.resolvidos, b.resolvidos === 1 ? 'resolvido' : 'resolvidos'],
    [b.abertos, b.abertos === 1 ? 'ainda aberto' : 'ainda abertos'],
  ];
  const coluna = UTIL / 3;
  const corpo = Math.min(...itens.map(([n]) => caber(numero(n), coluna - 30, 150, 60)));
  return {
    altura: 168,
    desenho: itens
      .map(([n, nome], i) => {
        const x = MARGEM + coluna * (i + 0.5);
        const divisa = i ? `<rect x="${MARGEM + coluna * i - 1.5}" y="4" width="3" height="160" fill="#D9DDE7"/>` : '';
        return `${divisa}${texto(numero(n), x, 108, corpo, { peso: 900 })}${texto(nome, x, 160, 38)}`;
      })
      .join(''),
  };
}

function categorias(b: Balanco): Bloco | null {
  if (!b.categorias.length) return null;
  const coluna = Math.min(UTIL / b.categorias.length, 230);
  const inicio = L / 2 - (coluna * b.categorias.length) / 2;
  const linhas = Math.max(...b.categorias.map(({ categoria }) => CATEGORIAS[categoria].nome.split(' ').length));
  return {
    altura: 110 + linhas * 34,
    desenho: b.categorias
      .map(({ categoria, total }, i) => {
        const x = inicio + coluna * (i + 0.5);
        // O número ao lado do losango, e os dois juntos no meio da coluna
        const n = numero(total);
        const largura = 96 + 8 + n.length * 34;
        const nome = CATEGORIAS[categoria].nome.split(' ');
        return (
          losango(categoria, x - largura / 2 + 48, 0, 96) +
          texto(n, x - largura / 2 + 104, 70, 60, { peso: 900, lado: 'start' }) +
          nome.map((p, k) => texto(p, x, 136 + k * 34, 30)).join('')
        );
      })
      .join(''),
  };
}

function bairros(b: Balanco, quantos: number): Bloco | null {
  if (!b.bairros.length) return null;
  const lista = b.bairros.slice(0, quantos);
  const FILEIRA = 66;
  const maior = lista[0].total;
  return {
    altura: 56 + lista.length * FILEIRA,
    desenho:
      texto(lista.length > 1 ? 'Bairros com mais problemas' : 'Onde estão os problemas', L / 2, 34, 42, { peso: 900 }) +
      lista
        .map(({ bairro, total }, i) => {
          const y = 56 + i * FILEIRA;
          return (
            texto(bairro, MARGEM, y + 36, caber(bairro, UTIL - 120, 36, 20), { lado: 'start' }) +
            texto(numero(total), L - MARGEM, y + 36, 38, { peso: 900, lado: 'end' }) +
            `<rect x="${MARGEM}" y="${y + 48}" width="${UTIL}" height="12" rx="6" fill="#E9ECF3"/>` +
            `<rect x="${MARGEM}" y="${y + 48}" width="${Math.max(12, (UTIL * total) / maior)}" height="12" rx="6" fill="${TINTA}"/>`
          );
        })
        .join(''),
  };
}

/**
 * O resumo do período em uma imagem para Instagram e WhatsApp. Nos stories, o topo e o pé ficam livres:
 * o aplicativo põe os botões dele por cima.
 */
export function svgBalanco(b: Balanco, r: Relatorio, cidade: Pick<Cidade, 'nome' | 'uf'>, formato: Formato): string {
  const A = FORMATOS[formato].altura;
  const story = formato === 'story';
  const corre = r.geradoEm < limitesDoPeriodo(r.periodo).fim;
  const folga = story ? 150 : 0;
  const topo = folga + (corre ? 362 : 324);
  const pe = A - (story ? 290 : 160);
  const nome = nomeDoPeriodo(r.periodo);
  const quando = nome[0].toUpperCase() + nome.slice(1);
  const lugar = `${cidade.nome}/${cidade.uf}`;

  const montar = (quantos: number) => {
    const blocos = [numeros(b), categorias(b), bairros(b, quantos)].filter((x) => x !== null);
    // O espaço que sobra é dividido por igual, para a imagem ficar cheia com um bairro ou com cinco
    return { blocos, vao: (pe - topo - blocos.reduce((s, x) => s + x.altura, 0)) / (blocos.length + 1) };
  };
  let quantos = MAX_BAIRROS;
  while (quantos > 3 && montar(quantos).vao < VAO_MINIMO) quantos--;
  const { blocos, vao } = montar(quantos);
  let y = topo;
  const meio = blocos.map((x) => {
    y += vao;
    const g = `<g transform="translate(0 ${y})">${x.desenho}</g>`;
    y += x.altura;
    return g;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}" viewBox="0 0 ${L} ${A}" font-family="Overpass">
  <rect width="${L}" height="${A}" fill="#FFFFFF"/>
  <rect width="${L}" height="${topo}" fill="${TINTA}"/>
  <g transform="translate(0 ${folga})">
    <svg x="322" y="42" width="72" height="72" viewBox="${CAIXA_SIMBOLO}">${simboloSimples('b', CORES.branco)}</svg>
    <g transform="translate(412 63) scale(.32)">${nomeEmLinha({ letra: CORES.branco, destaque: CORES.ciano })}</g>
    ${texto(TITULOS[r.periodo.tipo], L / 2, 200, 88, { peso: 900, cor: CORES.amarelo })}
    ${texto(quando, L / 2, 256, caber(quando, UTIL, 38, 24), { cor: '#FFFFFF' })}
    ${texto(lugar, L / 2, 298, caber(lugar, UTIL, 32, 22), { cor: '#FFFFFF' })}
    ${corre ? texto(`Parcial, até ${noDiaHora(r.geradoEm)}`, L / 2, 338, 28, { cor: CORES.amarelo }) : ''}
  </g>
  ${meio.join('\n  ')}
  <rect y="${pe}" width="${L}" height="${A - pe}" fill="${CORES.amarelo}"/>
  <g transform="translate(0 ${pe + (story ? 40 : 0)})">
    ${texto('Números dos relatos de moradores. Registre o seu em', L / 2, 58, 32)}
    ${texto(config.urlPublica.replace(/^https?:\/\//, ''), L / 2, 122, 60, { peso: 900 })}
  </g>
</svg>`;
}
