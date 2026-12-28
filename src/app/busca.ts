const simples = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Procura em qualquer parte do nome, sem ligar para acento: "joao" acha "Parque Residencial Dr. João Oliveira Machado". */
export function procurar<T extends { nome: string }>(lista: T[], texto: string): T[] {
  const partes = simples(texto).split(/\s+/).filter(Boolean);
  return partes.length ? lista.filter((x) => partes.every((p) => simples(x.nome).includes(p))) : lista;
}
