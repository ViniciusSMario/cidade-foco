import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, it } from 'vitest';

const C = 'cidades/rp';
const cidade = {
  nome: 'Rio Pardo', uf: 'SP', codigoIbge: '3549706', centro: { lat: -21.6, lng: -46.9 }, zoom: 14,
  limites: { sul: -21.7, oeste: -47, norte: -21.5, leste: -46.8 }, categorias: ['agua'], ativa: true,
  fotosExigemAprovacao: true, relatosParaAvisar: 1,
};
const bairro = { nome: 'Centro', centro: { lat: -21.6, lng: -46.9 }, tipo: 'urbano', ativo: true };
const comunicado = (por: string) => ({
  titulo: 'Manutenção na rede', texto: 'Das 8h às 12h, sem água.', orgaoNome: 'Companhia', orgaoTipo: 'concessionaria',
  categoria: 'agua', bairros: [], link: '', publicado: true, inicioEm: Timestamp.now(), fimEm: null, criadoPor: por, criadoEm: Timestamp.now(),
});

let amb: RulesTestEnvironment;
beforeAll(async () => {
  amb = await initializeTestEnvironment({
    projectId: 'demo-regras',
    firestore: { host: '127.0.0.1', port: 8288, rules: readFileSync('firestore.rules', 'utf8') },
    storage: { host: '127.0.0.1', port: 9219, rules: readFileSync('storage.rules', 'utf8') },
  });
  await amb.withSecurityRulesDisabled(async (x) => {
    const db = x.firestore();
    const por = (c: string, d: object) => setDoc(doc(db, c), d);
    await Promise.all([
      por(C, cidade),
      por('cidades/desligada', { ...cidade, ativa: false }),
      por('cidades/desligada/bairros/centro', bairro),
      por('cidades/desligada/resumos/centro', { totalAbertas: 1 }),
      por('cidades/desligada/contatos/c1', { nome: 'x' }),
      por('cidades/desligada/ocorrencias/o1', { visivel: true, status: 'aberta', relatos: 1 }),
      por('cidades/desligada/ocorrencias/o1/historico/h1', { para: 'aberta' }),
      por('cidades/desligada/comunicados/c1', comunicado('geral')),
      por(`${C}/bairros/centro`, bairro),
      por(`${C}/ocorrencias/visivel`, { visivel: true, status: 'aberta', relatos: 1 }),
      por(`${C}/ocorrencias/oculta`, { visivel: false, status: 'aberta', relatos: 1 }),
      por(`${C}/ocorrencias/visivel/privado/autoria`, { uid: 'ana' }),
      por(`${C}/ocorrencias/visivel/privado/votos`, { denuncias: { ana: 'x' } }),
      por(`${C}/ocorrencias/visivel/confirmacoes/ana`, { relatou: true }),
      por(`${C}/ocorrencias/oculta/historico/h1`, { para: 'aberta' }),
      por(`${C}/inscricoes/ana`, { token: 'x' }),
      por(`${C}/pedidosBairro/fartura`, { nome: 'Fartura', pedidos: 2 }),
      por(`${C}/comunicados/rascunho`, { ...comunicado('geral'), publicado: false }),
      por(`${C}/patrocinadores/p1`, { nome: 'x' }),
      por('administradores/geral', { papel: 'geral', cidades: [] }),
      por('administradores/daqui', { papel: 'cidade', cidades: ['rp'] }),
      por('administradores/outra', { papel: 'cidade', cidades: ['mococa'] }),
      por('administradores/falso', { papel: 'geral', cidades: [] }),
      por('sistema/sal', { valor: 'segredo' }),
      por('limites/x', { n: 1 }),
      por('perguntas/x', { uid: 'ana' }),
      por(`${C}/visitas/2026-12-28`, { dia: '2026-12-28', visitas: 3, aparelhos: 2, novos: 1 }),
      por('administradores/daqui/aparelhos/a1', { token: 'x' }),
    ]);
    await uploadBytes(ref(x.storage(), 'publico/rp/o1/a.jpg'), new Uint8Array(4), { contentType: 'image/jpeg' });
    await uploadBytes(ref(x.storage(), 'pendentes/rp/o1/b.jpg'), new Uint8Array(4), { contentType: 'image/jpeg' });
    await uploadBytes(ref(x.storage(), 'ocultas/rp/o1/c.jpg'), new Uint8Array(4), { contentType: 'image/jpeg' });
  });
});
afterAll(() => amb.cleanup());

const senha = { firebase: { sign_in_provider: 'password', identities: {} } } as const;
const anonima = { firebase: { sign_in_provider: 'anonymous', identities: {} } } as const;
const visitante = () => amb.unauthenticatedContext().firestore();
const ana = () => amb.authenticatedContext('ana', anonima).firestore();
const adm = (u: string) => amb.authenticatedContext(u, senha).firestore();

describe('o que o público lê', () => {
  it('cidade ativa e bairros, sim', async () => {
    await assertSucceeds(getDoc(doc(visitante(), C)));
    await assertSucceeds(getDocs(query(collection(visitante(), `${C}/bairros`), limit(500))));
  });
  it('cidade desligada e tudo o que há nela, não; a administração geral, sim', async () => {
    const d = 'cidades/desligada';
    for (const c of [d, `${d}/bairros/centro`, `${d}/resumos/centro`, `${d}/contatos/c1`, `${d}/ocorrencias/o1`, `${d}/ocorrencias/o1/historico/h1`, `${d}/comunicados/c1`]) {
      await assertFails(getDoc(doc(visitante(), c)));
      await assertSucceeds(getDoc(doc(adm('geral'), c)));
    }
    await assertFails(getDocs(query(collection(visitante(), `${d}/ocorrencias`), where('visivel', '==', true), limit(10))));
    await assertFails(getDocs(query(collection(visitante(), `${d}/comunicados`), where('publicado', '==', true), limit(10))));
  });
  it('lista inteira de uma vez, não: até 500 por pedido', async () => {
    const v = visitante();
    const listas = [
      query(collection(v, 'cidades'), where('ativa', '==', true)),
      query(collection(v, 'categorias')),
      query(collection(v, `${C}/bairros`)),
      query(collection(v, `${C}/resumos`)),
      query(collection(v, `${C}/contatos`)),
      query(collection(v, `${C}/ocorrencias`), where('visivel', '==', true)),
      query(collection(v, `${C}/ocorrencias/visivel/historico`)),
      query(collection(v, `${C}/comunicados`), where('publicado', '==', true)),
    ];
    for (const l of listas) {
      await assertFails(getDocs(l));
      await assertFails(getDocs(query(l, limit(501))));
      await assertSucceeds(getDocs(query(l, limit(500))));
    }
  });
  it('ocorrência visível, sim; oculta e seu histórico, não', async () => {
    await assertSucceeds(getDoc(doc(visitante(), `${C}/ocorrencias/visivel`)));
    await assertFails(getDoc(doc(visitante(), `${C}/ocorrencias/oculta`)));
    await assertFails(getDocs(query(collection(visitante(), `${C}/ocorrencias/oculta/historico`), limit(10))));
  });
  it('lista só com o filtro de visíveis', async () => {
    const o = collection(visitante(), `${C}/ocorrencias`);
    await assertSucceeds(getDocs(query(o, where('visivel', '==', true), limit(10))));
    await assertFails(getDocs(query(o, limit(10))));
  });
  it('quem relatou e quem confirmou, nunca', async () => {
    await assertFails(getDoc(doc(visitante(), `${C}/ocorrencias/visivel/privado/autoria`)));
    await assertFails(getDoc(doc(ana(), `${C}/ocorrencias/visivel/privado/autoria`)));
    await assertFails(getDocs(collection(ana(), `${C}/ocorrencias/visivel/confirmacoes`)));
    await assertFails(getDoc(doc(amb.authenticatedContext('beto', anonima).firestore(), `${C}/ocorrencias/visivel/confirmacoes/ana`)));
  });
  it('o próprio voto e a própria inscrição, sim', async () => {
    await assertSucceeds(getDoc(doc(ana(), `${C}/ocorrencias/visivel/confirmacoes/ana`)));
    await assertSucceeds(getDoc(doc(ana(), `${C}/inscricoes/ana`)));
  });
  it('rascunho, patrocinador, administradores e controle interno, não', async () => {
    for (const c of [`${C}/comunicados/rascunho`, `${C}/patrocinadores/p1`, 'administradores/geral', 'sistema/sal', 'limites/x', 'perguntas/x', `${C}/visitas/2026-12-28`, `${C}/pedidosBairro/fartura`, 'administradores/daqui/aparelhos/a1'])
      await assertFails(getDoc(doc(ana(), c)));
  });
});

describe('o que o morador escreve direto no banco: nada', () => {
  it.each([
    `${C}/ocorrencias/nova`, `${C}/ocorrencias/visivel`, `${C}/ocorrencias/visivel/confirmacoes/ana`, `${C}/resumos/centro`,
    `${C}/inscricoes/ana`, `${C}/comunicados/falso`, `${C}/bairros/novo`, `${C}/pedidosBairro/novo`, 'administradores/ana', 'limites/x', C,
  ])('%s', (c) => assertFails(setDoc(doc(ana(), c), { visivel: true, papel: 'geral' })));
});

describe('administração', () => {
  it('sessão anônima não vira administradora, mesmo com o documento', () =>
    assertFails(getDoc(doc(amb.authenticatedContext('falso', anonima).firestore(), `${C}/ocorrencias/oculta`))));
  it('visitas e aparelhos: cada um só vê os da própria cidade e os próprios', async () => {
    await assertSucceeds(getDocs(collection(adm('daqui'), `${C}/visitas`)));
    await assertFails(getDocs(collection(adm('outra'), `${C}/visitas`)));
    await assertFails(setDoc(doc(adm('daqui'), `${C}/visitas/2026-12-28`), { visitas: 999 }));
    await assertSucceeds(getDoc(doc(adm('daqui'), 'administradores/daqui/aparelhos/a1')));
    await assertFails(getDoc(doc(adm('geral'), 'administradores/daqui/aparelhos/a1')));
  });
  it('da cidade: vê ocultas e autoria, cadastra bairro', async () => {
    await assertSucceeds(getDocs(collection(adm('daqui'), `${C}/ocorrencias`)));
    await assertSucceeds(getDoc(doc(adm('daqui'), `${C}/ocorrencias/visivel/privado/autoria`)));
    await assertFails(getDoc(doc(adm('daqui'), `${C}/ocorrencias/visivel/privado/votos`)));
    await assertFails(getDocs(collection(adm('geral'), `${C}/ocorrencias/visivel/confirmacoes`)));
    await assertFails(getDoc(doc(adm('geral'), `${C}/ocorrencias/visivel/confirmacoes/ana`)));
    await assertSucceeds(setDoc(doc(adm('daqui'), `${C}/bairros/vila-nova`), { ...bairro, nome: 'Vila Nova' }));
    await assertFails(setDoc(doc(adm('daqui'), `${C}/bairros/ruim`), { ...bairro, extra: 1 }));
  });
  it('pedidos de bairro: lê e descarta os da própria cidade, sem inventar nem mudar a conta', async () => {
    const p = `${C}/pedidosBairro/fartura`;
    await assertSucceeds(getDocs(collection(adm('daqui'), `${C}/pedidosBairro`)));
    await assertFails(getDocs(collection(adm('outra'), `${C}/pedidosBairro`)));
    await assertFails(getDocs(query(collection(visitante(), `${C}/pedidosBairro`), limit(10))));
    await assertFails(updateDoc(doc(adm('geral'), p), { pedidos: 999 }));
    await assertFails(deleteDoc(doc(adm('outra'), p)));
    await assertFails(deleteDoc(doc(ana(), p)));
    await assertSucceeds(deleteDoc(doc(adm('daqui'), p)));
  });
  it('telefones: todos leem; só a administração da cidade muda, no formato certo', async () => {
    const c = { nome: 'Ouvidoria', telefone: '(19) 3682-7803', sobre: '', categorias: ['lixo'] };
    const caminho = `${C}/contatos/ouvidoria`;
    const d = doc(adm('daqui'), caminho);
    await assertSucceeds(setDoc(d, c));
    await assertSucceeds(setDoc(d, { ...c, categorias: [], sobre: 'Dias úteis' }));
    await assertSucceeds(getDocs(query(collection(visitante(), `${C}/contatos`), limit(30))));
    for (const ruim of [
      { ...c, telefone: 'javascript:alert(1)' }, { ...c, telefone: '12' }, { ...c, nome: '' }, { ...c, sobre: 'x'.repeat(121) },
      { ...c, categorias: ['barulho'] }, { ...c, categorias: 'lixo' }, { ...c, link: 'https://x' }, { nome: 'Sem telefone' },
    ])
      await assertFails(setDoc(d, ruim));
    await assertFails(setDoc(doc(adm('outra'), caminho), c));
    await assertFails(setDoc(doc(ana(), caminho), c));
    await assertFails(deleteDoc(doc(ana(), caminho)));
    await assertSucceeds(deleteDoc(d));
  });
  it('de outra cidade: não entra nesta', async () => {
    await assertFails(getDoc(doc(adm('outra'), `${C}/ocorrencias/oculta`)));
    await assertFails(setDoc(doc(adm('outra'), `${C}/bairros/vila-nova`), bairro));
    await assertFails(setDoc(doc(adm('outra'), `${C}/comunicados/x`), comunicado('outra')));
  });
  it('da cidade: ajusta, mas não liga, desliga, renomeia nem cria cidade', async () => {
    await assertSucceeds(updateDoc(doc(adm('daqui'), C), { relatosParaAvisar: 3 }));
    await assertSucceeds(updateDoc(doc(adm('daqui'), C), { categorias: ['agua', 'lixo'] }));
    await assertFails(updateDoc(doc(adm('daqui'), C), { categorias: ['agua', 'barulho'] }));
    for (const e of ['contato@cidade.online', '']) await assertSucceeds(updateDoc(doc(adm('daqui'), C), { emailContato: e }));
    for (const e of ['contato', 'a@b.com?bcc=x@y.com', `${'x'.repeat(120)}@a.com`, 7, null]) await assertFails(updateDoc(doc(adm('daqui'), C), { emailContato: e }));
    await assertFails(updateDoc(doc(adm('outra'), C), { emailContato: 'contato@cidade.online' }));
    await assertFails(updateDoc(doc(ana(), C), { emailContato: 'contato@cidade.online' }));
    await assertFails(updateDoc(doc(adm('daqui'), C), { ativa: false }));
    await assertFails(updateDoc(doc(adm('daqui'), C), { nome: 'Outra' }));
    await assertFails(setDoc(doc(adm('daqui'), 'cidades/nova'), cidade));
    await assertSucceeds(setDoc(doc(adm('geral'), 'cidades/nova'), { ...cidade, emailContato: 'contato@cidade.online' }));
  });
  it('ninguém altera ocorrência, contagem ou equipe direto', async () => {
    await assertFails(updateDoc(doc(adm('geral'), `${C}/ocorrencias/visivel`), { relatos: 999 }));
    await assertFails(setDoc(doc(adm('geral'), `${C}/resumos/centro`), { totalAbertas: 0 }));
    await assertFails(setDoc(doc(adm('daqui'), 'administradores/daqui'), { papel: 'geral', cidades: [] }));
    await assertFails(setDoc(doc(adm('geral'), 'administradores/novo'), { papel: 'geral', cidades: [] }));
  });
  it('comunicado: válido entra, link sem https ou autor trocado não', async () => {
    const c = `${C}/comunicados`;
    await assertSucceeds(setDoc(doc(adm('daqui'), `${c}/ok`), comunicado('daqui')));
    await assertFails(setDoc(doc(adm('daqui'), `${c}/a`), { ...comunicado('daqui'), link: 'javascript:alert(1)' }));
    await assertFails(setDoc(doc(adm('daqui'), `${c}/b`), comunicado('geral')));
    await assertSucceeds(deleteDoc(doc(adm('daqui'), `${c}/ok`)));
  });
});

describe('fotos', () => {
  const st = (u: string) => amb.authenticatedContext(u, anonima).storage();
  const jpg = { contentType: 'image/jpeg' };
  const nome = '11111111-aaaa.jpg';
  it('ninguém grava direto: a foto só entra pela função', async () => {
    for (const caminho of [`envios/ana/${nome}`, `pendentes/rp/o1/${nome}`, `publico/rp/o1/${nome}`, nome])
      await assertFails(uploadBytes(ref(st('ana'), caminho), new Uint8Array(10), jpg));
  });
  it('aprovada é pública; pendente e a de relato oculto são fechadas', async () => {
    const v = amb.unauthenticatedContext().storage();
    await assertSucceeds(getBytes(ref(v, 'publico/rp/o1/a.jpg')));
    await assertFails(getBytes(ref(v, 'pendentes/rp/o1/b.jpg')));
    await assertFails(getBytes(ref(v, 'ocultas/rp/o1/c.jpg')));
    await assertFails(getBytes(ref(st('ana'), 'pendentes/rp/o1/b.jpg')));
  });
});
