/* Sal App — intermediário da API.Bible (Cloudflare Worker)

   Por que existe: os termos da API.Bible exigem que a chave fique em segredo.
   O site é público (GitHub Pages), então a chave não pode ir no index.html.
   Este Worker guarda a chave como "secret" e repassa só os pedidos permitidos.

   Como publicar (painel da Cloudflare, sem instalar nada):
   1. Workers & Pages → Create → Worker → dê o nome "sal-biblia" → Deploy.
   2. Edit code → apague o exemplo, cole TODO este arquivo → Deploy.
   3. Settings → Variables and Secrets → Add → Type: Secret,
      Name: API_BIBLE_KEY, Value: a sua chave da API.Bible → Deploy.
   4. Copie o endereço do Worker (ex.: https://sal-biblia.SEUNOME.workers.dev)
      e coloque em AB_PROXY no index.html.

   O que ele aceita:
   - só pedidos vindos de https://sal-apps.github.io (e localhost para testes);
   - só leitura (GET) de capítulos e busca;
   - só as Bíblias listadas em BIBLES (o pacote da Sociedade Bíblica do Brasil).
   Nada é guardado aqui: cada pedido vai direto para a API.Bible. */

const API = 'https://rest.api.bible/v1/';

const ORIGINS = [
  'https://sal-apps.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

// Pacote "Brazil Bible Society Bundle"
const BIBLES = new Set([
  'afc24de218ef6e38-01', // ARA  — Almeida Revista e Atualizada
  '3129f41d6c0103b0-01', // ARC  — Almeida Revista e Corrigida
  '1368c5774fbd64c0-01', // NAA  — Nova Almeida Atualizada
  'acef2bc597c450a1-01', // NTLH — Nova Tradução na Linguagem de Hoje
  '75a75f8742d7f40f-01', // TB   — Tradução Brasileira
]);

// bibles/{id} | bibles/{id}/chapters/{LIVRO.CAP} | bibles/{id}/search
const ROUTE = /^bibles\/([0-9a-f]{16}-\d{2})(?:\/(chapters\/[1-3A-Z]{3}\.\d{1,3}|search))?$/;

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function reply(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(origin ? cors(origin) : {}) },
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ORIGINS.includes(origin) ? origin : '';

    if (request.method === 'OPTIONS') {
      return allowed ? new Response(null, { status: 204, headers: cors(allowed) }) : new Response(null, { status: 403 });
    }
    if (!allowed) return reply(403, { error: 'origem não permitida' });
    if (request.method !== 'GET') return reply(405, { error: 'método não permitido' }, allowed);
    if (!env.API_BIBLE_KEY) return reply(500, { error: 'chave não configurada no Worker' }, allowed);

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+/, '').replace(/^v1\//, '');
    const m = path.match(ROUTE);
    if (!m || !BIBLES.has(m[1])) return reply(404, { error: 'caminho não permitido' }, allowed);

    // Repassa só os parâmetros usados pelo app
    const keep = ['content-type', 'include-notes', 'include-titles', 'include-chapter-numbers', 'include-verse-numbers',
      'include-verse-spans', 'query', 'limit', 'offset', 'sort', 'fuzziness'];
    const qs = new URLSearchParams();
    for (const k of keep) if (url.searchParams.has(k)) qs.set(k, url.searchParams.get(k).slice(0, 200));

    const upstream = await fetch(API + path + (qs.toString() ? '?' + qs : ''), {
      headers: { 'api-key': env.API_BIBLE_KEY, 'Accept': 'application/json' },
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(allowed) },
    });
  },
};
