# Publicar na Hostinger

Tudo roda no plano Premium, com preço fixo. Se o site passar do limite do plano, ele fica lento ou sai do ar por um tempo; não gera cobrança.

Os nomes entre aspas são os botões do hPanel em inglês; no seu, podem aparecer em português.

## 1. Criar o site

1. Em <https://hpanel.hostinger.com>, abra **Websites > Add website > I need a new site > Web app**.
2. Escolha o domínio `cidadeinfoco.online`. Se ele já tiver um site criado, o hPanel pede para remover antes. Nessa tela, **deixe desmarcado** "Delete email service", para não perder o e-mail.
3. Escolha **Import your Git repository**, conecte o GitHub e selecione `cidade-foco`.
4. Na tela de configuração, confira um por um. **O hPanel sugere "Express" ("Expresso") ou "Vite": troque para "Other" ("Outro"). Só assim aparece o comando que monta o site.**

| Campo | Valor |
|---|---|
| Framework preset | Other |
| Branch | `main` |
| Node version | 24.x (ou 22.x) |
| Package manager | npm |
| Build command | `npm run build` |
| Output directory | deixe vazio (se exigir algo, `dist`) |
| Entry file | `pronto/servidor.cjs` |

5. Em **Environment variables**, deixe só a `CHAVE_INSTALACAO` e apague as outras linhas que ele sugerir. Preencha com uma frase longa e só sua, de 20 letras ou mais. Guarde essa frase: ela cria o seu acesso ao painel e recupera a senha. Não mande para ninguém.
6. Clique em **Deploy** e espere terminar. O site abre, mas ainda avisa que está voltando, porque falta o banco.

## 2. Criar o banco de dados

1. Em **Websites > Manage site > Databases**, no cartão **Hostinger MySQL**, clique em **Create**.
2. Guarde a senha, marque "I've saved the password" e clique em **Add to app**. A Hostinger preenche `DATABASE_URL` sozinha. Depois ela mostra instruções sobre `package.json` e `db.js`: ignore, o código já tem isso.
3. Clique em **Redeploy**, no alto da página do site.

Na primeira vez, o site cria as tabelas, a cidade, os 80 bairros e os telefones.

## 3. Entrar no painel

1. Abra <https://cidadeinfoco.online/admin/primeiro-acesso>.
2. Use a `CHAVE_INSTALACAO`, o seu e-mail e uma senha nova.
3. Em **Contatos**, ponha o e-mail público da cidade e ligue para cada telefone, para confirmar que atende.

## 4. Manter o site acordado

A hospedagem pode desligar um site que ficou sem visitas. Uma tarefa agendada o mantém ligado, e com ele as perguntas "já voltou?".

Em **Websites > Manage site > Cron Jobs**, crie uma do tipo **Custom**, com `*/10` em minuto e `*` nos outros quatro campos:

```
curl -s https://cidadeinfoco.online/api/saude
```

## 5. Conferir antes de divulgar

- [ ] O cadeado aparece no endereço. Se não aparecer, ative em **Security > SSL**.
- [ ] No celular, crie um relato com foto e aprove a foto no painel.
- [ ] Ative os avisos no celular e no painel (no iPhone, primeiro adicione o site à Tela de Início). Crie um relato em outro aparelho e veja se o painel é avisado.
- [ ] Mande o link de um relato no WhatsApp e veja se a imagem aparece.
- [ ] **Limite por internet.** Com o painel aberto no celular, abra <https://cidadeinfoco.online/api/painel/diagnostico> no Wi-Fi e depois nos dados móveis. O valor de `rede` tem que mudar. Se ficar igual, não divulgue ainda: a cidade inteira dividiria o mesmo limite de relatos.
- [ ] **Fotos em lugar seguro.** Na mesma página, `pastaFotos` não pode ter `hbuilds` nem `public_html` no caminho. Depois de um **Redeploy**, a foto do teste tem que continuar aparecendo.
- [ ] Apague os relatos de teste no painel.

## Depois de publicado

- **Atualizar:** cada envio à branch `main` no GitHub publica sozinho. O banco se atualiza ao ligar.
- **Mudou uma variável?** Clique em **Redeploy**.
- **Algo deu errado?** Veja **Deployments** (montagem) e **Runtime logs** (funcionamento). "O banco de dados não respondeu" quer dizer que `DATABASE_URL` está errada ou faltando.
- **Esqueceu a senha?** Repita o passo 3 com o mesmo e-mail. O acesso antigo cai em todos os aparelhos.
- **Cópias de segurança:** a Hostinger faz uma por semana. Baixe uma do banco antes de mudanças grandes, em **Backups**. As fotos ficam na pasta do domínio, fora do site: remover o site no hPanel apaga as fotos também.
- **Limites do plano:** 20 GB de espaço, somando as fotos, e 3 GB de banco.
