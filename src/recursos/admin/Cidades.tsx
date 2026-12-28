import { setDoc } from 'firebase/firestore';
import { useState } from 'react';
import { CATEGORIAS_IDS } from '@shared/categorias';
import { distanciaM } from '@shared/geo';
import { gerarSlug } from '@shared/texto';
import type { Cidade, ComId, Ponto } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, BotaoLink, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { documento } from '@/firebase/dados';
import { useAdmin } from './Admin';
import { MapaPonto } from './MapaPonto';
import { Janela, Titulo } from './pecas';

export function Cidades() {
  const { cidades } = useAdmin();
  const [editando, setEditando] = useState<ComId<Cidade> | 'nova' | null>(null);
  return (
    <>
      <Titulo
        sobre="Cada cidade tem seus próprios bairros, relatos, comunicados e administradores. Uma cidade nova começa desligada."
        acao={<Botao tom="principal" onClick={() => setEditando('nova')}>Nova cidade</Botao>}
      >
        Cidades
      </Titulo>
      <ul className="divide-y divide-linha border-y border-linha">
        {cidades.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{c.nome}/{c.uf}</span>
              <span className="text-sm text-tinta-2">{c.ativa ? 'No ar' : 'Desligada'}, endereço /{c.id}</span>
            </span>
            <BotaoLink to={`/admin/${c.id}/bairros`}>Bairros</BotaoLink>
            <Botao onClick={() => setEditando(c)}>Editar</Botao>
          </li>
        ))}
      </ul>
      <Janela aberta={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === 'nova' ? 'Nova cidade' : 'Editar cidade'}>
        {editando && <Formulario atual={editando === 'nova' ? null : editando} aoSair={() => setEditando(null)} />}
      </Janela>
    </>
  );
}

const KM_POR_GRAU = 111.2;
const limitesDe = (c: Ponto, km: number) => {
  const la = km / KM_POR_GRAU;
  const ln = km / (KM_POR_GRAU * Math.cos((c.lat * Math.PI) / 180));
  const r = (v: number) => +v.toFixed(4);
  return { sul: r(c.lat - la), norte: r(c.lat + la), oeste: r(c.lng - ln), leste: r(c.lng + ln) };
};

function Formulario({ atual, aoSair }: { atual: ComId<Cidade> | null; aoSair: () => void }) {
  const { cidades } = useAdmin();
  const avisar = useAvisar();
  const raioAtual = atual ? Math.round(distanciaM(atual.centro, { lat: atual.limites.norte, lng: atual.centro.lng }) / 1000) : 15;
  const [f, setF] = useState({
    nome: atual?.nome ?? '',
    uf: atual?.uf ?? 'SP',
    codigoIbge: atual?.codigoIbge ?? '',
    centro: atual?.centro ?? cidades[0]?.centro ?? { lat: -21.6, lng: -46.89 },
    raio: raioAtual,
    ativa: atual?.ativa ?? false,
  });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const mudar = (m: Partial<typeof f>) => setF((x) => ({ ...x, ...m }));
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setErro('');
        const nome = f.nome.trim();
        const id = atual?.id ?? gerarSlug(nome);
        if (id.length < 3 || id === 'admin') return setErro('Escreva o nome da cidade.');
        if (!atual && cidades.some((c) => c.id === id)) return setErro('Esta cidade já existe.');
        if (!/^[A-Z]{2}$/.test(f.uf)) return setErro('Use a sigla do estado, como SP.');
        if (!/^\d{7}$/.test(f.codigoIbge)) return setErro('O código do IBGE tem 7 números.');
        const centro = { lat: +f.centro.lat.toFixed(5), lng: +f.centro.lng.toFixed(5) };
        const mexeuNaArea = !atual || f.raio !== raioAtual || centro.lat !== atual.centro.lat || centro.lng !== atual.centro.lng;
        const { id: _, ...resto } = atual ?? { id: '' };
        setOcupado(true);
        try {
          await setDoc(documento<Cidade>('cidades', id), {
            zoom: 14,
            categorias: [...CATEGORIAS_IDS],
            fotosExigemAprovacao: true,
            relatosParaAvisar: 2,
            ...(resto as Partial<Cidade>),
            nome,
            uf: f.uf,
            codigoIbge: f.codigoIbge,
            centro,
            limites: mexeuNaArea ? limitesDe(centro, f.raio) : atual.limites,
            ativa: f.ativa,
          });
          avisar(atual ? 'Cidade salva.' : 'Cidade criada. Agora cadastre os bairros.');
          aoSair();
        } catch (x) {
          setErro(mensagemErro(x));
          setOcupado(false);
        }
      }}
    >
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Campo rotulo="Nome">
          <input value={f.nome} maxLength={80} required onChange={(e) => mudar({ nome: e.target.value })} className={CAMPO} />
        </Campo>
        <Campo rotulo="Estado">
          <input value={f.uf} maxLength={2} required onChange={(e) => mudar({ uf: e.target.value.toUpperCase() })} className={CAMPO} />
        </Campo>
      </div>
      <Campo rotulo="Código do IBGE" ajuda="São 7 números. Está na página da cidade em cidades.ibge.gov.br.">
        <input value={f.codigoIbge} inputMode="numeric" maxLength={7} required onChange={(e) => mudar({ codigoIbge: e.target.value.replace(/\D/g, '') })} className={CAMPO} />
      </Campo>
      <div>
        <p className="mb-1 font-bold">Centro da cidade</p>
        <MapaPonto ponto={f.centro} zoom={atual ? 13 : 9} aoMudar={(centro) => mudar({ centro })} />
      </div>
      <Campo rotulo="Do centro até a divisa, em km" ajuda="Relatos fora dessa área são recusados.">
        <input type="number" min={2} max={150} value={f.raio} onChange={(e) => mudar({ raio: Number(e.target.value) || 15 })} className={`${CAMPO} !w-28`} />
      </Campo>
      <label className="flex min-h-11 items-center gap-2 font-bold">
        <input type="checkbox" className="size-5 accent-tinta" checked={f.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} />
        Cidade no ar
      </label>
      {erro && <Recado tom="erro">{erro}</Recado>}
      <Botao type="submit" tom="principal" ocupado={ocupado}>Salvar cidade</Botao>
    </form>
  );
}
