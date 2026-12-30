import { DIAS_GUARDAR_AUTORIA } from '@shared/regras';

/** A mesma lista em Sobre e nos termos, para as duas páginas nunca dizerem coisas diferentes. */
export const ListaPrivacidade = () => (
  <ul className="mt-1 list-disc space-y-1.5 pl-5 text-tinta-2 marker:text-tinta">
    <li>Não pedimos nome, telefone nem endereço.</li>
    <li>Quando falta água ou energia na sua casa, o relato mostra só o bairro. A posição do seu aparelho não é enviada.</li>
    <li>Contamos quantas vezes o site é aberto, só em números. Nada nessa conta diz quem abriu.</li>
    <li>Buracos, terrenos, lixo e lugares sem água ou energia, como uma praça, têm o ponto arredondado para cerca de 10 metros.</li>
    <li>As fotos perdem os dados escondidos, como a localização, antes de serem guardadas.</li>
    <li>Telefones, e-mails, CPFs e números de casa são retirados do texto quando reconhecidos.</li>
    <li>
      Um código aleatório liga o relato ao seu aparelho, para evitar repetição e abuso, e para só você ver a lista dos seus. Só a
      administração vê o de quem relatou. Tudo isso é apagado até {DIAS_GUARDAR_AUTORIA} dias depois de o problema ser fechado.
    </li>
    <li>
      Se você junta uma foto, o mesmo código fica com ela só até a administração aprovar ou recusar o envio.
    </li>
    <li>
      Votos da mesma internet contam juntos, para uma pessoa não se passar por várias. Para isso guardamos um código embaralhado,
      que não mostra o endereço e é apagado depois que o relato fecha.
    </li>
  </ul>
);
