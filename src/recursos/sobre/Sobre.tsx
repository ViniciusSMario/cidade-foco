import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCidade } from '@/app/CidadeProvedor';
import { Botao } from '@/componentes/basicos';
import { Logo, Losango } from '@/componentes/simbolos';
import { LEMA } from '@shared/marca';
import { DIAS_GUARDAR_AUTORIA } from '@shared/regras';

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
  const { cidade } = useCidade();
  const [instalar, setInstalar] = useState(guardado);
  useEffect(() => {
    const f = () => setInstalar(guardado);
    addEventListener('pode-instalar', f);
    return () => removeEventListener('pode-instalar', f);
  }, []);
  return (
    <div className="space-y-7 [&_h2]:text-lg [&_h2]:font-extrabold [&_p]:mt-1 [&_p]:text-tinta-2">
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
          Este site não aciona nenhum serviço. Fio caído, incêndio ou risco de vida: ligue 193 (Bombeiros) ou 199 (Defesa Civil).
        </p>
      </section>
      <section>
        <h2>Sua privacidade</h2>
        <ul className="mt-1 list-disc space-y-1.5 pl-5 text-tinta-2 marker:text-tinta">
          <li>Não pedimos nome, telefone nem endereço.</li>
          <li>Falta de água e de energia aparecem só pelo bairro. A posição do seu aparelho não é enviada.</li>
          <li>Contamos quantas vezes o site é aberto, só em números. Nada nessa conta diz quem abriu.</li>
          <li>Buracos, terrenos e lixo têm o ponto arredondado para cerca de 10 metros.</li>
          <li>As fotos perdem os dados escondidos, como a localização, antes de serem guardadas.</li>
          <li>Telefones, e-mails, CPFs e números de casa são retirados do texto quando reconhecidos.</li>
          <li>
            Um código aleatório liga o relato ao seu aparelho, para evitar repetição e abuso. Só a administração vê o de quem
            relatou. Tudo isso é apagado até {DIAS_GUARDAR_AUTORIA} dias depois de o problema ser fechado.
          </li>
          <li>
            Votos da mesma internet contam juntos, para uma pessoa não se passar por várias. Para isso guardamos um código embaralhado,
            que não mostra o endereço e é apagado depois que o relato fecha.
          </li>
        </ul>
      </section>
      <p className="!text-sm">
        Mapa e bairros: colaboradores do OpenStreetMap.{' '}
        <Link to="/admin" className="font-bold text-tinta underline underline-offset-4">Acesso da administração</Link>
      </p>
    </div>
  );
}
