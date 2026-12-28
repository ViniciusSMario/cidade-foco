import { getFirestore } from 'firebase-admin/firestore';
import { LISTA_CATEGORIAS } from '../shared/categorias';
import { gerarSlug } from '../shared/texto';
import * as saoJose from './cidades/sao-jose-do-rio-pardo';
import { conectar } from './conexao';

/** Cria categorias, cidade, bairros e telefones. Só cria o que falta: nunca passa por cima de ajuste feito no painel. */
const { projeto } = conectar();
const db = getFirestore();

const criarSeFaltar = async (caminho: string, dados: object) => {
  try {
    await db.doc(caminho).create(dados);
    return 1;
  } catch (e) {
    if ((e as { code?: number }).code === 6) return 0; // já existe
    throw e;
  }
};

const cidades = [saoJose];
let criados = 0;
for (const c of LISTA_CATEGORIAS)
  criados += await criarSeFaltar(`categorias/${c.id}`, { nome: c.nome, cor: c.cor, ordem: c.ordem, ativa: true });
for (const c of cidades) {
  criados += await criarSeFaltar(`cidades/${c.id}`, c.cidade);
  for (const b of c.bairros) criados += await criarSeFaltar(`cidades/${c.id}/bairros/${gerarSlug(b.nome)}`, b);
  // Telefone se apaga no painel: com algum já cadastrado, o que falta foi retirado de propósito
  if ((await db.collection(`cidades/${c.id}/contatos`).limit(1).get()).empty)
    for (const t of c.contatos) criados += await criarSeFaltar(`cidades/${c.id}/contatos/${gerarSlug(t.nome)}`, t);
}
console.log(`Dados iniciais em ${projeto}: ${criados} documento(s) criado(s).`);
