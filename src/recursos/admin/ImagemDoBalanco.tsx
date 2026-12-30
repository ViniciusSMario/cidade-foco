import { Share } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FORMATOS, nomeDaImagem, resumirBalanco, type Formato, type Relatorio } from '@shared/relatorio';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, Espera, Recado } from '@/componentes/basicos';
import { buscarArquivo, entregar } from '@/servidor/arquivo';
import { mensagemErro } from '@/servidor/pedir';
import { useCidadeAdmin } from './Admin';

/** A prévia já é o arquivo final. Por isso o menu de compartilhar abre no primeiro toque. */
export function ImagemDoBalanco({ r, consulta }: { r: Relatorio; consulta: string }) {
  const { cidade } = useCidadeAdmin();
  const avisar = useAvisar();
  const [formato, setFormato] = useState<Formato>('feed');
  const [imagem, setImagem] = useState<{ arquivo: File; url: string } | null>(null);
  const [erro, setErro] = useState('');
  // O relatório é renovado a cada minuto; a imagem, só quando um número muda
  const contas = JSON.stringify(resumirBalanco(r, cidade.categorias));
  const nome = nomeDaImagem(cidade.id, r.periodo, formato);

  useEffect(() => {
    let vale = true;
    let url = '';
    setErro('');
    buscarArquivo(`/api/painel/${cidade.id}/balanco.png?${consulta}&formato=${formato}`, nome).then(
      (arquivo) => {
        if (!vale) return;
        url = URL.createObjectURL(arquivo);
        setImagem({ arquivo, url });
      },
      (e) => vale && setErro(mensagemErro(e)),
    );
    return () => {
      vale = false;
      setImagem(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [cidade.id, consulta, formato, nome, contas]);

  const enviar = async () => {
    if (!imagem) return;
    try {
      const como = await entregar(imagem.arquivo);
      if (como === 'salvo') avisar('Imagem salva nos downloads.');
      if (como === 'toque') setErro('O celular não abriu o menu. Toque de novo.');
    } catch (e) {
      setErro(mensagemErro(e));
    }
  };

  return (
    <div className="mt-3 border-t border-linha pt-4">
      <div className="mx-auto max-w-72">
        <div className="flex rounded-lg bg-white p-1" role="group" aria-label="Formato da imagem">
          {(Object.keys(FORMATOS) as Formato[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={formato === f}
              onClick={() => setFormato(f)}
              className={`min-h-11 flex-1 rounded-md px-3 pt-0.5 leading-tight font-bold ${formato === f ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}
            >
              {FORMATOS[f].nome}
            </button>
          ))}
        </div>
        <div className="mt-3 grid place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-linha" style={{ aspectRatio: `1080 / ${FORMATOS[formato].altura}` }}>
          {imagem ? <img src={imagem.url} alt="Prévia da imagem do balanço" className="w-full" /> : !erro && <Espera texto="Desenhando" />}
        </div>
        {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
        <Botao tom="escuro" className="mt-3 w-full" disabled={!imagem} onClick={enviar}>
          <Share className="size-5" aria-hidden="true" /> Enviar ou salvar
        </Botao>
      </div>
    </div>
  );
}
