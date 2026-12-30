import { Camera, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_FOTOS } from '@shared/regras';
import { reduzir } from './preparar';

interface FotoLocal {
  id: string;
  blob: Blob;
  previa: string;
}

/** As fotos escolhidas no aparelho, já reduzidas, esperando o envio. */
export function useFotos(aoFalhar: (mensagem: string) => void) {
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const ref = useRef(fotos);
  ref.current = fotos;
  const soltar = () => ref.current.forEach((f) => URL.revokeObjectURL(f.previa));
  useEffect(() => soltar, []);
  return {
    fotos,
    escolher: async (arquivos: File[]) => {
      aoFalhar('');
      try {
        for (const a of arquivos.slice(0, MAX_FOTOS - ref.current.length)) {
          const blob = await reduzir(a);
          setFotos((l) => [...l, { id: crypto.randomUUID(), blob, previa: URL.createObjectURL(blob) }].slice(0, MAX_FOTOS));
        }
      } catch (e) {
        aoFalhar((e as Error).message);
      }
    },
    tirar: (f: FotoLocal) => {
      URL.revokeObjectURL(f.previa);
      setFotos((l) => l.filter((x) => x.id !== f.id));
    },
    limpar: () => {
      soltar();
      setFotos([]);
    },
  };
}
type Selecao = ReturnType<typeof useFotos>;

/** O botão que abre a câmera ou a galeria do celular. */
export const EscolherFoto = (p: { escolher: Selecao['escolher']; className: string; children: ReactNode }) => (
  <label className={`cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta ${p.className}`}>
    {p.children}
    <input
      type="file"
      accept="image/*"
      multiple
      className="sr-only"
      onChange={(e) => {
        void p.escolher([...(e.target.files ?? [])]);
        e.target.value = '';
      }}
    />
  </label>
);

export function SeletorFotos({ fotos, escolher, tirar }: Selecao) {
  return (
    <ul className="flex flex-wrap gap-2">
      {fotos.map((f, i) => (
        <li key={f.id} className="relative">
          <img src={f.previa} alt={`Foto ${i + 1} escolhida`} className="size-24 rounded-lg object-cover" />
          <button
            type="button"
            aria-label={`Tirar a foto ${i + 1}`}
            onClick={() => tirar(f)}
            className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-tinta text-white ring-2 ring-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </li>
      ))}
      {fotos.length < MAX_FOTOS && (
        <li>
          <EscolherFoto
            escolher={escolher}
            className="grid size-24 place-items-center content-center gap-1 rounded-lg border-2 border-dashed border-tinta-3 text-sm font-bold hover:border-tinta hover:bg-fundo"
          >
            <Camera className="size-6" aria-hidden="true" /> Adicionar
          </EscolherFoto>
        </li>
      )}
    </ul>
  );
}
