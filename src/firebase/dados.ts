import {
  collection,
  doc,
  onSnapshot,
  type CollectionReference,
  type DocumentReference,
  type Query,
} from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import type { ComId } from '@shared/tipos';
import { db } from './conexao';

export const col = <T>(...p: [string, ...string[]]) => collection(db, ...p) as unknown as CollectionReference<T>;
export const documento = <T>(...p: [string, ...string[]]) => doc(db, ...p) as unknown as DocumentReference<T>;

interface Estado<T> {
  dados: T;
  carregando: boolean;
  erro: Error | null;
}
/** Guarda de qual consulta veio a resposta: enquanto não bate com a pedida, está carregando. */
interface Resposta<T> {
  chave: string | null;
  dados: T;
  erro: Error | null;
}

const NADA: never[] = [];

/** Escuta uma consulta em tempo real. `chave` identifica a consulta (mudou, reassina); null = desligada. */
export function useConsulta<T>(chave: string | null, montar: () => Query<T>): Estado<ComId<T>[]> {
  const [r, setR] = useState<Resposta<ComId<T>[]>>({ chave: null, dados: NADA, erro: null });
  const ref = useRef(montar);
  ref.current = montar;
  useEffect(() => {
    if (chave === null) return;
    return onSnapshot(
      ref.current(),
      (s) => setR({ chave, dados: s.docs.map((d) => ({ ...d.data(), id: d.id })), erro: null }),
      (erro) => {
        console.error(`Consulta ${chave}`, erro);
        setR({ chave, dados: NADA, erro });
      },
    );
  }, [chave]);
  const atual = chave !== null && r.chave === chave;
  return { dados: atual ? r.dados : NADA, erro: atual ? r.erro : null, carregando: chave !== null && !atual };
}

/**
 * Escuta um documento. null = não existe (ou a pessoa não pode ver).
 * Sem conexão, o que não está guardado no aparelho também chega como inexistente. Só o servidor pode dizer que não
 * existe: até lá, segue carregando, com `semConexao`.
 */
export function useDocumento<T>(caminho: string | null): Estado<ComId<T> | null> & { semConexao: boolean } {
  const [r, setR] = useState<Resposta<ComId<T> | null> & { semConexao?: boolean }>({ chave: null, dados: null, erro: null });
  useEffect(() => {
    if (caminho === null) return;
    return onSnapshot(
      doc(db, caminho) as unknown as DocumentReference<T>,
      // Sem isto, a confirmação do servidor de que não existe não chegaria: nada mudou nos dados
      { includeMetadataChanges: true },
      (d) => {
        const v = d.data();
        setR({ chave: caminho, dados: v ? { ...v, id: d.id } : null, erro: null, semConexao: !v && d.metadata.fromCache });
      },
      (erro) => setR({ chave: caminho, dados: null, erro }),
    );
  }, [caminho]);
  const atual = caminho !== null && r.chave === caminho;
  const semConexao = atual && r.semConexao === true;
  return { dados: atual ? r.dados : null, erro: atual ? r.erro : null, carregando: caminho !== null && (!atual || semConexao), semConexao };
}

/** Escuta alguns documentos soltos ao mesmo tempo. O resultado segue a ordem pedida; undefined = ainda carregando. */
export function useDocumentos<T>(caminhos: string[]): (ComId<T> | null | undefined)[] {
  const [r, setR] = useState<Record<string, ComId<T> | null>>({});
  const chave = caminhos.join('|');
  useEffect(() => {
    const guardar = (c: string, v: ComId<T> | null) => setR((antes) => ({ ...antes, [c]: v }));
    const parar = (chave ? chave.split('|') : []).map((c) =>
      onSnapshot(
        doc(db, c) as unknown as DocumentReference<T>,
        (d) => {
          const v = d.data();
          guardar(c, v ? { ...v, id: d.id } : null);
        },
        () => guardar(c, null),
      ),
    );
    return () => parar.forEach((f) => f());
  }, [chave]);
  return caminhos.map((c) => r[c]);
}
