import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCidade } from '@/app/CidadeProvedor';
import { Botao } from '@/componentes/basicos';
import { Logo, Losango } from '@/componentes/simbolos';
import { LEMA } from '@shared/marca';
import { Telefones } from '@/componentes/Telefones';
import { ListaPrivacidade } from './Privacidade';
import { LINK, PAGINA_DE_TEXTO } from './estilo';

interface PedidoInstalar extends Event {
  prompt: () => Promise<void>;
}
let guardado: PedidoInstalar | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  guardado = e as PedidoInstalar;
  dispatchEvent(new Event('pode-instalar'));
});

export function Sobre() {
  const { cidade, contatos } = useCidade();
  const [instalar, setInstalar] = useState(guardado);
  useEffect(() => {
    const f = () => setInstalar(guardado);
    addEventListener('pode-instalar', f);
    return () => removeEventListener('pode-instalar', f);
  }, []);
  return (
    <div className={PAGINA_DE_TEXTO}>
      <header className="flex flex-col items-center text-center">
        <h1><Logo largura={168} /></h1>
        <p className="mt-4!">{LEMA}</p>
      </header>
      {instalar && (
        <Botao
          tom="escuro"
          onClick={async () => {
            await instalar.prompt();
            guardado = null;
            setInstalar(null);
          }}
        >
          Instalar no aparelho
        </Botao>
      )}
      <section>
        <h2>Como funciona</h2>
        <p>
          Moradores de {cidade.nome} registram falta de água, falta de energia, buracos, terrenos abandonados e lixo acumulado. Outros moradores
          confirmam, e avisam quando acaba. O mapa muda na hora para todo mundo.
        </p>
        <p>
          Quem relatou não precisa voltar para conferir: depois de um tempo, o site pergunta se já acabou. Com respostas suficientes, de casas
          diferentes, o relato é fechado sozinho.
        </p>
        <p>
          O que você registrou ou confirmou fica em <Link to={`/${cidade.id}/meus`} className={LINK}>Meus relatos</Link>, no alto da tela. Em
          qualquer relato dá para juntar fotos, inclusive de como ficou depois do conserto.
        </p>
      </section>
      <section>
        <h2>Relato não é aviso oficial</h2>
        <ul className="mt-2 space-y-3">
          <li className="flex items-center gap-3">
            <Losango categoria="agua" tamanho={44} />
            <span><strong>Losango:</strong> relato de morador. Ninguém da companhia ou da prefeitura conferiu.</span>
          </li>
          <li className="flex items-center gap-3">
            <span className="grid h-8 w-11 shrink-0 place-items-center rounded-sm bg-oficial pt-0.5 text-[0.6875rem] font-extrabold text-white">Oficial</span>
            <span><strong>Placa azul:</strong> comunicado de concessionária ou órgão público.</span>
          </li>
        </ul>
      </section>
      <section>
        <h2>Emergência</h2>
        <p>
          Este site não aciona nenhum serviço. Fio caído, incêndio ou risco de vida: ligue <a href="tel:193" className={LINK}>193</a> (Bombeiros) ou{' '}
          <a href="tel:199" className={LINK}>199</a> (Defesa Civil).
        </p>
      </section>
      {contatos.length > 0 && (
        <section>
          <h2>Telefones de quem resolve</h2>
          <p>Relatar aqui avisa os vizinhos, mas não abre chamado. Para pedir o conserto, ligue:</p>
          <Telefones contatos={contatos} />
        </section>
      )}
      <section>
        <h2>Sua privacidade</h2>
        <ListaPrivacidade />
        <p className="mt-3!">
          <Link to={`/${cidade.id}/termos`} className={LINK}>Termos de uso, privacidade e contato</Link>
        </p>
      </section>
      <p className="!text-sm">
        Mapa e bairros: colaboradores do OpenStreetMap.{' '}
        <Link to="/admin" reloadDocument className={LINK}>Acesso da administração</Link>
      </p>
    </div>
  );
}
