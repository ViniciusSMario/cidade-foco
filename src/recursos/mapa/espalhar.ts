/**
 * Evita que um marcador cubra o outro. Trabalha em pixels do zoom atual: ao aproximar o mapa,
 * os pontos se separam sozinhos e cada marcador volta para o lugar exato.
 */
export interface No {
  id: string;
  /** Lugar de verdade, em pixels. */
  x: number;
  y: number;
  raio: number;
  /** Quanto cede ao ser empurrado. 0 = não sai do lugar. */
  cede: number;
}

export interface Lugar {
  /** Mais de um = não coube separado, vira um grupo. */
  ids: string[];
  x: number;
  y: number;
  raio: number;
}

export interface Opcoes {
  /** Até quantos pixels um marcador pode se afastar do lugar de verdade. */
  limite: number;
  /** Raio do marcador de grupo; null = nunca agrupa. */
  raioGrupo: number | null;
}

interface Corpo extends Lugar {
  casaX: number;
  casaY: number;
  cede: number;
}

const PASSOS = 60;
/** Sobreposição que ainda se tolera: um canto encostando no outro não esconde nada. */
const FOLGA = 0.86;

/** Percorre só os pares próximos: ordenados por x, basta olhar os vizinhos da lista. */
function pares(corpos: Corpo[], visitar: (a: Corpo, b: Corpo, dx: number, dy: number, dist: number) => void) {
  const l = [...corpos].sort((a, b) => a.x - b.x);
  const alcance = 2 * Math.max(0, ...l.map((c) => c.raio));
  for (let i = 0; i < l.length; i++)
    for (let j = i + 1; j < l.length && l[j].x - l[i].x < alcance; j++) {
      const dx = l[j].x - l[i].x;
      const dy = l[j].y - l[i].y;
      const dist = Math.hypot(dx, dy);
      if (dist < l[i].raio + l[j].raio) visitar(l[i], l[j], dx, dy, dist);
    }
}

function afastar(corpos: Corpo[], limite: number): void {
  corpos.forEach((c) => ((c.x = c.casaX), (c.y = c.casaY)));
  const ordem = new Map(corpos.map((c, i) => [c, i]));
  for (let passo = 0; passo < PASSOS; passo++) {
    let mexeu = false;
    pares(corpos, (a, b, dx, dy, dist) => {
      const total = a.cede + b.cede;
      const falta = a.raio + b.raio - dist;
      if (!total || falta < 0.5) return;
      if (dist < 0.5) {
        // No mesmo ponto não há direção: o primeiro da lista vai para a esquerda, os seguintes abrem em leque
        const [i, j] = [ordem.get(a)!, ordem.get(b)!];
        const angulo = (Math.abs(j - i) - 1) * 2.4;
        dx = Math.cos(angulo) * Math.sign(j - i);
        dy = Math.sin(angulo) * Math.sign(j - i);
        dist = 1;
      }
      const f = falta / dist / total;
      a.x -= dx * f * a.cede;
      a.y -= dy * f * a.cede;
      b.x += dx * f * b.cede;
      b.y += dy * f * b.cede;
      mexeu = true;
    });
    for (const c of corpos) {
      const d = Math.hypot(c.x - c.casaX, c.y - c.casaY);
      if (d <= limite) continue;
      c.x = c.casaX + ((c.x - c.casaX) * limite) / d;
      c.y = c.casaY + ((c.y - c.casaY) * limite) / d;
    }
    if (!mexeu) return;
  }
}

/** Junta, dois a dois, quem continua se cobrindo mesmo depois de afastar. */
function juntar(corpos: Corpo[], raioGrupo: number): Corpo[] | null {
  const apertados: { a: Corpo; b: Corpo; d: number }[] = [];
  pares(corpos, (a, b, _dx, _dy, dist) => {
    if (dist < (a.raio + b.raio) * FOLGA && a.cede && b.cede)
      apertados.push({ a, b, d: Math.hypot(a.casaX - b.casaX, a.casaY - b.casaY) });
  });
  if (!apertados.length) return null;
  const usados = new Set<Corpo>();
  const novos: Corpo[] = [];
  for (const { a, b } of apertados.sort((p, q) => p.d - q.d)) {
    if (usados.has(a) || usados.has(b)) continue;
    usados.add(a).add(b);
    const n = a.ids.length + b.ids.length;
    const media = (p: number, q: number) => (p * a.ids.length + q * b.ids.length) / n;
    const casaX = media(a.casaX, b.casaX);
    const casaY = media(a.casaY, b.casaY);
    novos.push({ ids: [...a.ids, ...b.ids], x: casaX, y: casaY, casaX, casaY, raio: raioGrupo, cede: 1 });
  }
  return [...corpos.filter((c) => !usados.has(c)), ...novos];
}

export function espalhar(nos: No[], { limite, raioGrupo }: Opcoes): Lugar[] {
  let corpos = nos.map((n): Corpo => ({ ids: [n.id], x: n.x, y: n.y, casaX: n.x, casaY: n.y, raio: n.raio, cede: n.cede }));
  afastar(corpos, limite);
  while (raioGrupo !== null) {
    const menos = juntar(corpos, raioGrupo);
    if (!menos) break;
    corpos = menos;
    afastar(corpos, limite);
  }
  return corpos.map(({ ids, x, y, raio }) => ({ ids, x, y, raio }));
}

export interface Caixa {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/**
 * Nome embaixo do círculo; se bater em outro, em cima; se não couber, só o número (o nome volta ao aproximar).
 * Quem vem primeiro na lista escolhe primeiro.
 */
export function acomodarNomes(
  itens: { id: string; x: number; y: number; raio: number; largura: number; altura: number }[],
): Map<string, 'baixo' | 'cima' | null> {
  const ocupadas: Caixa[] = [];
  const bate = (c: Caixa) =>
    ocupadas.some((o) => Math.abs(o.x - c.x) * 2 < o.largura + c.largura && Math.abs(o.y - c.y) * 2 < o.altura + c.altura) ||
    itens.some((i) => Math.hypot(Math.max(0, Math.abs(i.x - c.x) - c.largura / 2), Math.max(0, Math.abs(i.y - c.y) - c.altura / 2)) < i.raio - 1);
  return new Map(
    itens.map((i) => {
      for (const lado of ['baixo', 'cima'] as const) {
        const c = { x: i.x, y: i.y + (lado === 'baixo' ? 1 : -1) * (i.raio + i.altura / 2), largura: i.largura, altura: i.altura };
        if (bate(c)) continue;
        ocupadas.push(c);
        return [i.id, lado];
      }
      return [i.id, null];
    }),
  );
}
