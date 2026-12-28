import type { CollectionReference, DocumentReference } from 'firebase-admin/firestore';
import type {
  AparelhoAdmin,
  Autoria,
  Bairro,
  Bloqueio,
  Cidade,
  Comunicado,
  Confirmacao,
  EventoHistorico,
  Inscricao,
  Ocorrencia,
  PedidoBairro,
  Pergunta,
  ResumoBairro,
  VisitasDoDia,
  Votos,
} from '@shared/tipos';
import { db } from './firebase';

type Col<T> = CollectionReference<T, T & FirebaseFirestore.DocumentData>;
type Doc<T> = DocumentReference<T, T & FirebaseFirestore.DocumentData>;

const cidade = (c: string) => db.collection('cidades').doc(c);

export const refs = {
  cidade: (c: string) => cidade(c) as unknown as Doc<Cidade>,
  bairro: (c: string, b: string) => cidade(c).collection('bairros').doc(b) as unknown as Doc<Bairro>,
  pedidoBairro: (c: string, id: string) => cidade(c).collection('pedidosBairro').doc(id) as unknown as Doc<PedidoBairro>,
  resumo: (c: string, b: string) => cidade(c).collection('resumos').doc(b) as unknown as Doc<ResumoBairro>,
  ocorrencias: (c: string) => cidade(c).collection('ocorrencias') as unknown as Col<Ocorrencia>,
  ocorrencia: (c: string, o: string) => cidade(c).collection('ocorrencias').doc(o) as unknown as Doc<Ocorrencia>,
  confirmacoes: (c: string, o: string) =>
    cidade(c).collection('ocorrencias').doc(o).collection('confirmacoes') as unknown as Col<Confirmacao>,
  historico: (c: string, o: string) =>
    cidade(c).collection('ocorrencias').doc(o).collection('historico') as unknown as Col<EventoHistorico>,
  autoria: (c: string, o: string) =>
    cidade(c).collection('ocorrencias').doc(o).collection('privado').doc('autoria') as unknown as Doc<Autoria>,
  votos: (c: string, o: string) =>
    cidade(c).collection('ocorrencias').doc(o).collection('privado').doc('votos') as unknown as Doc<Votos>,
  comunicado: (c: string, id: string) => cidade(c).collection('comunicados').doc(id) as unknown as Doc<Comunicado>,
  inscricao: (c: string, uid: string) => cidade(c).collection('inscricoes').doc(uid) as unknown as Doc<Inscricao>,
  aviso: (c: string, id: string) => cidade(c).collection('avisos').doc(id),
  bloqueados: (c: string) => cidade(c).collection('bloqueados') as unknown as Col<Bloqueio>,
  pergunta: (hash: string) => db.collection('perguntas').doc(hash) as unknown as Doc<Pergunta>,
  visitas: (c: string, dia: string) => cidade(c).collection('visitas').doc(dia) as unknown as Doc<VisitasDoDia>,
  administrador: (uid: string) => db.collection('administradores').doc(uid),
  aparelhosAdmin: (uid: string) => db.collection('administradores').doc(uid).collection('aparelhos') as unknown as Col<AparelhoAdmin>,
};
