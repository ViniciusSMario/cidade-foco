/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { ExpirationPlugin } from 'workbox-expiration';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import type { ConfirmarResposta, ResponderEntrada } from '@shared/tipos';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

void self.skipWaiting();
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
const inicio = createHandlerBoundToURL('/index.html');
// O painel vem do servidor, porque a página dele declara outro atalho para a tela de início. Sem internet, vale a guardada.
registerRoute(new NavigationRoute((o) => fetch(o.request).catch(() => inicio(o)), { allowlist: [/^\/admin(\/|$)/] }));
registerRoute(new NavigationRoute(inicio, { denylist: [/^\/(api|cartao|fotos)\//] }));
// O mapa da cidade, e só ele, fica guardado para abrir sem internet. Nada do painel nem do que a pessoa respondeu.
registerRoute(
  ({ url }) => /^\/api\/cidades\/[^/]+\/mapa$/.test(url.pathname),
  new NetworkFirst({ cacheName: 'mapa', networkTimeoutSeconds: 8, plugins: [new ExpirationPlugin({ maxEntries: 3 })] }),
);

interface Aviso {
  titulo?: string;
  corpo?: string;
  caminho?: string;
  etiqueta?: string;
  /** Só nas perguntas ("já voltou?"): chave que autoriza a resposta e o texto dos dois botões. */
  chave?: string;
  sim?: string;
  nao?: string;
}

/** `actions` e `renotify` existem nos navegadores, mas ainda não nos tipos do TypeScript. */
type OpcoesAviso = NotificationOptions & { actions?: { action: string; title: string }[]; renotify?: boolean };

const mostrar = (titulo: string, o: OpcoesAviso) =>
  self.registration.showNotification(titulo, { icon: '/icones/icone-192.png', badge: '/icones/selo-96.png', lang: 'pt-BR', ...o });

self.addEventListener('push', (e) => {
  let d: Aviso = {};
  try {
    d = (e.data?.json() as Aviso | null) ?? {};
  } catch {
    /* mensagem fora do formato: mostra o texto padrão */
  }
  e.waitUntil(
    mostrar(d.titulo ?? 'Cidade InFoco', {
      body: d.corpo ?? 'Há novidades no seu bairro.',
      tag: d.etiqueta,
      data: d,
      // Onde os botões não existem (iPhone), o toque abre o relato, que faz a mesma pergunta
      ...(d.chave && d.etiqueta
        ? {
            renotify: true,
            actions: [
              { action: 'resolvido', title: d.sim ?? 'Já acabou' },
              { action: 'continua', title: d.nao ?? 'Ainda não' },
            ],
          }
        : {}),
    }),
  );
});

async function abrir(caminho: string): Promise<void> {
  // Só abre páginas do próprio site
  const url = new URL(caminho.startsWith('/') && !caminho.startsWith('//') ? caminho : '/', self.location.origin).href;
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const aberta = janelas[0];
  if (aberta) {
    await aberta.focus();
    await aberta.navigate(url).catch(() => self.clients.openWindow(url));
  } else await self.clients.openWindow(url);
}

/** Responde sem abrir o site. Sem internet, abre o relato para a pessoa tentar por lá. */
async function responder(d: Aviso, voto: ResponderEntrada['voto']): Promise<void> {
  let titulo: string;
  let corpo: string;
  try {
    const r = await fetch('/api/responderPergunta', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chave: d.chave, voto } satisfies Partial<ResponderEntrada>),
    });
    const j = (await r.json()) as Partial<ConfirmarResposta> & { mensagem?: string };
    if (r.status >= 500) throw new Error(String(r.status));
    titulo = r.ok ? 'Anotado. Obrigado!' : 'Não deu para anotar';
    corpo = !r.ok
      ? (j.mensagem ?? 'Toque para abrir o relato.')
      : voto === 'continua'
        ? 'O relato continua no mapa.'
        : j.status === 'resolvida'
          ? 'O relato foi marcado como resolvido.'
          : j.faltam === 1
            ? 'Falta mais uma pessoa para fechar o relato.'
            : `Faltam mais ${j.faltam} pessoas para fechar o relato.`;
  } catch {
    return abrir(d.caminho ?? '/');
  }
  await mostrar(titulo, { body: corpo, tag: d.etiqueta, silent: true, data: { caminho: d.caminho } });
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = (e.notification.data as Aviso | null) ?? {};
  const voto = e.action === 'resolvido' || e.action === 'continua' ? e.action : null;
  e.waitUntil(voto && d.chave ? responder(d, voto) : abrir(String(d.caminho ?? '/')));
});
