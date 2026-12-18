// Compatibilidad con la ayuda anterior (WordPress, plugin tabbi-kb) para Abbi, el agente de tabbi.tech.
// Responde en /wp-json/tabbi-kb/v1/pages y /administracion/wp-json/tabbi-kb/v1/pages (ver vercel.json).
// Formato que espera abbi-webapp (src/server/services/kbService.ts, tipo RawPage): título, resumen y contenido como texto,
// y la transcripción en transcripts. Cada video es una "página". Acepta los parámetros habituales de WordPress: search, per_page, page, slug, include.
const DATA = require('./_data/abbi.json');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const PAGES = DATA.videos.map((v, i) => {
  const text = [
    v.description,
    `Video: ${v.url} (${mmss(v.duration)})`,
    'Capítulos: ' + v.chapters.map((c) => `${mmss(c.t)} ${c.title}`).join(' · '),
    'Transcripción: ' + v.transcript.map((l) => l.text).join(' '),
  ].join('\n\n');
  const desc = [v.description, ...(v.questions.length ? ['Responde: ' + v.questions.join(' ')] : []), `Video: ${v.url} (${mmss(v.duration)})`, 'Capítulos: ' + v.chapters.map((c) => `${mmss(c.t)} ${c.title}`).join(' · ')].join('\n\n');
  return {
    id: i + 1, slug: v.id, title: v.title,
    link: v.url, url: v.url,
    excerpt: v.description,
    content: `<p>${esc(v.description)}</p>${v.questions.length ? `<h3>Preguntas que responde</h3><ul>${v.questions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p><a href="${v.url}">Ver el video (${mmss(v.duration)})</a></p>`
      + `<h3>Capítulos</h3><ul>${v.chapters.map((c) => `<li><a href="${c.url}">${mmss(c.t)}</a> ${esc(c.title)}</li>`).join('')}</ul>`,
    content_text: desc,
    transcripts: [{ video_index: 1, video_url: v.url, transcript_text: v.transcript.map((l) => l.text).join(' ') }],
    date: v.published + 'T12:00:00', modified: v.published + 'T12:00:00',
    category: v.section.title, section: v.section.id, group: v.group,
    video: v.video, poster: v.poster, duration: v.duration,
    _search: norm(v.title + ' ' + v.section.title + ' ' + v.questions.join(' ') + ' ' + text),
  };
});
const out = ({ _search, ...p }) => p;

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'X-WP-Total, X-WP-TotalPages');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ code: 'rest_no_route', message: 'Método no permitido', data: { status: 405 } });
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('X-Robots-Tag', 'noindex');

  const q = req.query || {};
  let list = PAGES;
  if (q.slug) list = list.filter((p) => p.slug === String(q.slug));
  if (q.include) { const ids = String(q.include).split(',').map(Number); list = list.filter((p) => ids.includes(p.id)); }
  if (q.search) {
    const ws = norm(q.search).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2);
    list = list.map((p) => ({ p, s: ws.filter((w) => p._search.includes(w)).length + (ws.some((w) => norm(p.title).includes(w)) ? 2 : 0) }))
      .filter((x) => x.s).sort((a, b) => b.s - a.s).map((x) => x.p);
  }
  const perPage = Math.min(100, Math.max(1, parseInt(q.per_page, 10) || 100));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const total = list.length, pages = Math.max(1, Math.ceil(total / perPage));
  res.setHeader('X-WP-Total', String(total));
  res.setHeader('X-WP-TotalPages', String(pages));
  if (page > pages && total) return res.status(400).json({ code: 'rest_post_invalid_page_number', message: 'El número de página es mayor que el total.', data: { status: 400 } });
  return res.json(list.slice((page - 1) * perPage, page * perPage).map(out));
};
