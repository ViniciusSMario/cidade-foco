import { useId, useState } from 'react';
import { MAX_NOME_BAIRRO } from '@shared/texto';
import { procurar } from '@/app/busca';
import { useCidade } from '@/app/CidadeProvedor';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Recado } from '@/componentes/basicos';
import { pedirBairro } from '@/servidor/acoes';
import { mensagemErro } from '@/servidor/pedir';

/** "Meu bairro não está na lista": mostra os parecidos e, se não for nenhum, manda o nome para a administração. */
export function BairroQueFalta({ nomeInicial = '', aoEscolher }: { nomeInicial?: string; aoEscolher: (id: string) => void }) {
  const { cidade, bairros } = useCidade();
  const avisar = useAvisar();
  const campo = useId();
  const [estado, setEstado] = useState<'fechado' | 'aberto' | 'enviando' | 'feito'>('fechado');
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const parecidos = nome.trim().length > 2 ? procurar(bairros, nome).slice(0, 4) : [];

  const escolher = (id: string) => {
    aoEscolher(id);
    setEstado('fechado');
  };
  const enviar = async () => {
    setErro('');
    setEstado('enviando');
    try {
      const r = await pedirBairro({ cidadeId: cidade.id, nome });
      if (r.resultado === 'anotado') return setEstado('feito');
      avisar('Este bairro já está na lista.');
      escolher(r.bairroId);
    } catch (e) {
      setErro(mensagemErro(e));
      setEstado('aberto');
    }
  };

  if (estado === 'feito')
    return <Recado>Pedido anotado. Quando o bairro for cadastrado, ele aparece na lista. Para usar o site agora, escolha o bairro mais próximo.</Recado>;
  if (estado === 'fechado')
    return (
      <Botao tom="discreto" className="-ml-4" onClick={() => { setNome(nomeInicial.trim().slice(0, MAX_NOME_BAIRRO)); setErro(''); setEstado('aberto'); }}>
        Meu bairro não está na lista
      </Botao>
    );
  return (
    <div className="surgir mt-1 rounded-lg bg-fundo p-4">
      <label htmlFor={campo} className="block font-bold">Qual é o nome do bairro?</label>
      <input
        id={campo}
        autoFocus
        value={nome}
        maxLength={MAX_NOME_BAIRRO}
        autoComplete="off"
        onChange={(e) => setNome(e.target.value)}
        // Dentro do formulário do relato, o Enter publicaria o relato
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (nome.trim() && estado !== 'enviando') void enviar();
        }}
        className={`${CAMPO} mt-1`}
      />
      {parecidos.length > 0 && (
        <div className="mt-3">
          <p className="text-sm text-tinta-2">Já estão na lista. É algum destes?</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {parecidos.map((b) => <Botao key={b.id} onClick={() => escolher(b.id)}>{b.nome}</Botao>)}
          </div>
        </div>
      )}
      {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao tom="escuro" ocupado={estado === 'enviando'} disabled={!nome.trim()} onClick={enviar}>Pedir este bairro</Botao>
        <Botao tom="discreto" onClick={() => setEstado('fechado')}>Cancelar</Botao>
      </div>
    </div>
  );
}
