// API de la ayuda de Tabbi para Abbi, el agente de tabbi.tech.
// Solo lectura y contenido público: secciones, videos, capítulos, transcripciones y búsqueda.
//   GET /api/abbi                 descripción y rutas
//   GET /api/abbi/sections        secciones con sus videos
//   GET /api/abbi/videos          lista de videos (sin transcripción); ?section=<id>
//   GET /api/abbi/videos/<id>     un video con capítulos y transcripción
//   GET /api/abbi/search?q=...    búsqueda; ?limit=1..10 (5 por defecto)
//   GET /api/abbi/openapi.json    especificación OpenAPI 3.1
// Los datos los genera scripts/build.mjs en api/_data/abbi.json.
const DATA = require('./_data/abbi.json');

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ');
const STOP = new Set('a al como con cual cuales de del el en es esta este hay la las lo los me mi mis o para por puedo que se si sin su sus te tu un una uno y yo hago hacer quiero tabbi'.split(' '));
const terms = (q) => [...new Set(norm(q).split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)))];
const stem = (w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w);
const has = (text, w) => { const t = ' ' + text + ' '; return t.includes(' ' + w) || t.includes(stem(w)); };

const INDEX = DATA.videos.map((v) => ({
  v,
  title: norm(v.title + ' ' + (v.questions || []).join(' ')), section: norm(v.section.title + ' ' + (v.group || '')), desc: norm(v.description),
  chapters: v.chapters.map((c) => ({ c, n: norm(c.title) })),
  lines: v.transcript.map((l) => ({ l, n: norm(l.text) })),
}));

const summary = (v) => ({
  id: v.id, title: v.title, description: v.description, section: v.section, group: v.group,
  url: v.url, video: v.video, poster: v.poster, duration: v.duration, published: v.published,
});

function search(q, limit) {
  const ws = terms(q);
  if (!ws.length) return [];
  const out = [];
  for (const it of INDEX) {
    let score = 0, best = null;
    for (const w of ws) {
      if (has(it.title, w)) score += 6;
      if (has(it.section, w)) score += 3;
      if (has(it.desc, w)) score += 2;
      if (it.chapters.some((c) => has(c.n, w))) score += 2;
    }
    for (const ln of it.lines) {
      const hits = ws.filter((w) => has(ln.n, w)).length;
      if (hits && (!best || hits > best.hits)) best = { hits, l: ln.l };
    }
    if (best) score += best.hits * 2;
    if (!score) continue;
    const coverage = ws.filter((w) => has(it.title + ' ' + it.desc + ' ' + it.section, w) || it.lines.some((x) => has(x.n, w))).length / ws.length;
    score *= 0.5 + coverage;
    const t = best ? Math.floor(best.l.t) : 0;
    out.push({
      ...summary(it.v), score: Math.round(score * 10) / 10,
      match: best ? { t, text: best.l.text, url: t ? `${it.v.url}?t=${t}` : it.v.url } : null,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

function openapi(base) {
  const V = { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, section: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' } } }, group: { type: 'string' }, url: { type: 'string', description: 'Página del video en la ayuda. Para abrir en un minuto exacto, agregá ?t=SEGUNDOS.' }, video: { type: 'string', description: 'Archivo MP4' }, poster: { type: 'string' }, duration: { type: 'number', description: 'Segundos' }, published: { type: 'string', format: 'date' } } };
  return {
    openapi: '3.0.3',
    info: { title: 'Ayuda de Tabbi para Abbi', version: '1.0.1', description: 'Videos de ayuda de Tabbi (panel de gestión, POS, pedidos, marketing y reservas) con capítulos y transcripción. Solo lectura. Cuando respondas a un usuario, enlazá la página del video (url o match.url) en lugar del archivo MP4.' },
    servers: [{ url: base + '/api/abbi' }],
    paths: {
      '/search': { get: { operationId: 'buscarAyuda', summary: 'Busca videos de ayuda por tema o por algo que se dice en el video', parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' }, description: 'Pregunta o palabras clave del usuario' }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 10, default: 5 } }], responses: { 200: { description: 'Resultados ordenados por relevancia', content: { 'application/json': { schema: { type: 'object', properties: { query: { type: 'string' }, results: { type: 'array', items: { type: 'object', properties: { ...V.properties, score: { type: 'number' }, match: { type: 'object', nullable: true, properties: { t: { type: 'integer' }, text: { type: 'string' }, url: { type: 'string' } } } } } } } } } } } } } },
      '/videos': { get: { operationId: 'listarVideos', summary: 'Lista los videos (sin transcripción)', parameters: [{ name: 'section', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'Videos', content: { 'application/json': { schema: { type: 'object', properties: { videos: { type: 'array', items: V } } } } } } } } },
      '/videos/{id}': { get: { operationId: 'verVideo', summary: 'Un video con sus capítulos y su transcripción completa', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Video', content: { 'application/json': { schema: { type: 'object' } } } }, 404: { description: 'No existe' } } } },
      '/sections': { get: { operationId: 'listarSecciones', summary: 'Secciones de la ayuda con los ids de sus videos', responses: { 200: { description: 'Secciones', content: { 'application/json': { schema: { type: 'object' } } } } } } },
    },
  };
}

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('X-Robots-Tag', 'noindex');

  const q = req.query || {};
  const parts = String(q.path || '').split('/').filter(Boolean);
  const base = DATA.site.url;

  if (!parts.length) {
    return res.json({ name: 'Ayuda de Tabbi para Abbi', generated: DATA.generated, videos: DATA.videos.length, support: DATA.site.support,
      endpoints: { search: '/api/abbi/search?q=', videos: '/api/abbi/videos', video: '/api/abbi/videos/{id}', sections: '/api/abbi/sections', openapi: '/api/abbi/openapi.json' } });
  }
  const [a, b] = parts;
  if (a === 'openapi.json') return res.json(openapi(base));
  if (a === 'sections') return res.json({ sections: DATA.sections });
  if (a === 'search') {
    const text = String(q.q || '').slice(0, 300).trim();
    if (!text) return res.status(400).json({ error: 'missing_q' });
    const limit = Math.min(10, Math.max(1, parseInt(q.limit, 10) || 5));
    return res.json({ query: text, results: search(text, limit), support: DATA.site.support });
  }
  if (a === 'videos' && !b) {
    const list = q.section ? DATA.videos.filter((v) => v.section.id === q.section) : DATA.videos;
    return res.json({ videos: list.map(summary) });
  }
  if (a === 'videos' && b) {
    const v = DATA.videos.find((x) => x.id === b);
    return v ? res.json(v) : res.status(404).json({ error: 'not_found' });
  }
  return res.status(404).json({ error: 'not_found' });
};
