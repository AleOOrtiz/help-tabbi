// Genera el sitio estático en public/ a partir de data/*.json, src/ y static/.
// Sin dependencias: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const site = read('data/site.json');
// «Aprende según tu puesto» oculto por ahora; para mostrarlo, poner showRoles: true en el sitio.
const SHOW_ROLES = site.showRoles === true;
const db = read('data/videos.json');
const legacy = fs.existsSync(path.join(ROOT, 'data/legacy.json')) ? read('data/legacy.json').redirects : {};
const BASE = site.baseUrl.replace(/\/$/, '');

// ---------- utilidades ----------
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const isoDur = (s) => `PT${Math.floor(s / 60) ? Math.floor(s / 60) + 'M' : ''}${Math.round(s % 60)}S`;
const nVideos = (n) => `${n} ${n === 1 ? 'video' : 'videos'}`;
const fail = (m) => { console.error('ERROR: ' + m); process.exit(1); };

function write(rel, content) {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}
function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyDir(s, d); }
    else fs.copyFileSync(s, d);
  }
}

// ---------- validación ----------
const sections = new Map(db.sections.map((s) => [s.id, s]));
const ids = new Set();
const slugs = new Set();
for (const v of db.videos) {
  if (!/^[a-z0-9-]+$/.test(v.id)) fail(`id inválido: ${v.id}`);
  if (ids.has(v.id)) fail(`id repetido: ${v.id}`);
  ids.add(v.id);
  if (!sections.has(v.section)) fail(`${v.id}: sección inexistente ${v.section}`);
  const key = `${v.section}/${v.slug}`;
  if (slugs.has(key)) fail(`URL repetida: ${key}`);
  slugs.add(key);
  if (!v.duration || v.duration > 125) console.warn(`AVISO: ${v.id} dura ${v.duration}s (máximo 2 min)`);
}
for (const r of db.roles) for (const id of r.videos) if (!ids.has(id)) fail(`Puesto ${r.id}: video inexistente ${id}`);
for (const g of db.groups) for (const s of g.sections) if (!sections.has(s)) fail(`Grupo ${g.id}: sección inexistente ${s}`);

// ---------- modelo ----------
const sectionOrder = db.groups.flatMap((g) => g.sections);
const videosBySection = new Map(sectionOrder.map((s) => [s, db.videos.filter((v) => v.section === s)]));
const ordered = sectionOrder.flatMap((s) => videosBySection.get(s));
const urlOf = (v) => `/${v.section}/${v.slug}`;
const media = (v, ext) => `${site.mediaBase}/${v.file}.${ext}`;
const abs = (u) => (u.startsWith('http') ? u : BASE + u);
const byId = new Map(db.videos.map((v) => [v.id, v]));
const indexable = (v) => !v.example;
const nextOf = (v) => ordered[ordered.indexOf(v) + 1] || null;
const prevOf = (v) => ordered[ordered.indexOf(v) - 1] || null;
const fecha = (d) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));

// ---------- piezas comunes ----------
function head({ title, description, canonical, noindex = false, og = {}, extra = '' }) {
  return `<!doctype html>
<html lang="${site.lang}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : ''}
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="${site.locale}">
<meta property="og:title" content="${esc(og.title || title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="${og.type || 'website'}">
${og.image ? `<meta property="og:image" content="${esc(og.image)}">` : ''}
${og.video ? `<meta property="og:video" content="${esc(og.video)}"><meta property="og:video:type" content="video/mp4">` : ''}
<meta name="twitter:card" content="${og.image ? 'summary_large_image' : 'summary'}">
<meta name="theme-color" content="${site.brand.accent}">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/montserrat-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/styles.css">
<style>:root{--accent:${site.brand.accent};--accent-ink:${site.brand.accentInk};--font:${site.brand.font}}</style>
<script>try{var t=localStorage.getItem('tb-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
${extra}
</head>`;
}

function topbar() {
  return `<header class="tb-top">
  <button class="tb-iconbtn tb-menu-toggle" aria-label="Abrir menú" aria-expanded="false" aria-controls="tb-nav">☰</button>
  <a class="tb-brand" href="/"><img class="tb-logo-l" src="${site.brand.logo}" alt="${esc(site.product)}" width="104" height="39"><img class="tb-logo-d" src="${site.brand.logoDark}" alt="${esc(site.product)}" width="104" height="39"><span>Ayuda</span></a>
  <form class="tb-search" role="search" action="/" method="get">
    <input type="search" name="q" id="tb-q" placeholder="Buscá un tema o algo que se dice en un video" autocomplete="off" aria-label="Buscar en la ayuda">
    <div class="tb-results" id="tb-results" role="listbox" hidden></div>
  </form>
  <button class="tb-iconbtn" id="tb-theme" aria-label="Cambiar entre modo claro y oscuro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg></button>
  <button class="tb-iconbtn tb-admin" id="tb-admin" aria-label="Herramientas" title="Herramientas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg></button>
</header>`;
}

function nav(currentId = null) {
  const roles = db.roles.map((r) => `<li><a href="/puesto/${r.id}"${currentId === 'role:' + r.id ? ' aria-current="page"' : ''}>${esc(r.title)} <small>${r.videos.length}</small></a></li>`).join('');
  const groups = db.groups.map((g) => {
    const secs = g.sections.map((sid) => {
      const s = sections.get(sid);
      const vids = videosBySection.get(sid);
      const planned = db.plan.filter((p) => p.section === sid);
      const items = vids.map((v) => `<li><a href="${urlOf(v)}" data-vid="${v.id}" data-pub="${v.published}" data-dur="${v.duration}"${currentId === v.id ? ' aria-current="page"' : ''}><span class="tb-dot" aria-hidden="true"></span>${esc(v.title)}<small>${mmss(v.duration)}</small></a></li>`).join('');
      const soon = planned.map((p) => `<li class="tb-soon"><span>${esc(p.title)}</span><small>Próximamente</small></li>`).join('');
      const open = currentId && (currentId === 'sec:' + sid || vids.some((v) => v.id === currentId));
      return `<details class="tb-sec${s.kind === 'product' ? ' tb-prod' : ''}"${open ? ' open' : ''}><summary><a href="/${sid}">${esc(s.title)}</a><small data-prog-nav="${sid}">${vids.length}</small></summary><ul>${items}${soon}</ul></details>`;
    }).join('');
    if (g.collapsible) return `<details class="tb-group"${g.collapsed ? '' : ' open'}><summary>${esc(g.title)}</summary>${secs}</details>`;
    return `<div class="tb-group"><p class="tb-label">${esc(g.title)}</p>${secs}</div>`;
  }).join('');
  return `<nav class="tb-nav" id="tb-nav" aria-label="Índice de la ayuda">
  ${SHOW_ROLES ? `<p class="tb-label">Aprende según tu puesto</p>
  <ul class="tb-roles">${roles}</ul>` : ''}
  ${site.links.novedades ? `<a class="tb-external" href="${esc(site.links.novedades)}" target="_blank" rel="noopener">Novedades de ${esc(site.product)} ↗</a>` : ''}
  ${groups}
</nav>`;
}

function footer() {
  return `<footer class="tb-foot">
  <p>${esc(site.product)} · ${site.links.ayudaEscrita ? `<a href="${esc(site.links.ayudaEscrita)}">Ayuda escrita</a> · ` : ''}<a href="${esc(site.links.soporte)}">Mesa de ayuda</a> · <a href="${esc(site.links.sitioProducto)}">${esc(site.links.sitioProducto.replace(/^https?:\/\//, ''))}</a></p>
</footer>
<div class="tb-modal" id="tb-modal" hidden><div class="tb-modal-box" role="dialog" aria-modal="true" aria-labelledby="tb-modal-title"><button class="tb-iconbtn tb-close" aria-label="Cerrar">✕</button><div id="tb-modal-body"></div></div></div>
<script src="/assets/app.js" defer></script>
</body></html>`;
}

const shell = (headHtml, current, main) => `${headHtml}
<body>
<a class="tb-skip" href="#main">Ir al contenido</a>
${topbar()}
<div class="tb-layout">
${nav(current)}
<main id="main" class="tb-main">
${main}
</main>
</div>
${footer()}`;

const card = (v) => `<a class="tb-card" href="${urlOf(v)}" data-vid="${v.id}" data-pub="${v.published}">
  <span class="tb-thumb"><img src="${media(v, 'jpg')}" alt="" loading="lazy" width="320" height="180"><span class="tb-dur">${mmss(v.duration)}</span></span>
  <span class="tb-card-path">${esc(v.path.join(' › '))}</span>
  <span class="tb-card-title">${esc(v.title)}</span>
</a>`;

// ---------- página de video ----------
function videoPage(v) {
  const sec = sections.get(v.section);
  const canonical = BASE + urlOf(v);
  const next = nextOf(v);
  const title = `${v.title} · ${sec.title} · ${site.name}`;
  const fullText = v.transcript.map((l) => l.text).join(' ');
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: v.title,
      description: v.description,
      thumbnailUrl: [abs(media(v, 'jpg'))],
      uploadDate: `${v.published}T09:00:00-03:00`,
      duration: isoDur(v.duration),
      contentUrl: abs(media(v, 'mp4')),
      embedUrl: canonical,
      inLanguage: site.lang,
      transcript: fullText,
      publisher: { '@type': 'Organization', name: site.publisher.name, url: site.publisher.url, logo: { '@type': 'ImageObject', url: site.publisher.logo } },
      hasPart: v.chapters.map((c, i) => ({
        '@type': 'Clip',
        name: c.title,
        startOffset: c.t,
        endOffset: (v.chapters[i + 1] ? v.chapters[i + 1].t : v.duration),
        url: `${canonical}?t=${c.t}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: site.name, item: BASE + '/' },
        { '@type': 'ListItem', position: 2, name: sec.title, item: `${BASE}/${sec.id}` },
        { '@type': 'ListItem', position: 3, name: v.title, item: canonical },
      ],
    },
  ];
  const h = head({
    title, description: v.description, canonical, noindex: !indexable(v),
    og: { title: v.title, type: 'video.other', image: abs(media(v, 'jpg')), video: abs(media(v, 'mp4')) },
    extra: ld.map(jsonLd).join('\n'),
  });
  const chapters = v.chapters.map((c) => `<li><a href="?t=${c.t}" data-t="${c.t}"><time>${mmss(c.t)}</time>${esc(c.title)}</a></li>`).join('');
  const transcript = v.transcript.map((l) => `<p><a href="?t=${l.t}" data-t="${l.t}"><time>${mmss(l.t)}</time></a> ${esc(l.text)}</p>`).join('\n');
  const secVids = videosBySection.get(v.section), pos = secVids.indexOf(v) + 1, prev = prevOf(v);
  const main = `<article class="tb-video" data-id="${v.id}" data-title="${esc(v.title)}" data-mp4="${media(v, 'mp4')}" data-file="${v.file}.mp4">
  <p class="tb-path">${v.path.map(esc).join(' › ')}</p>
  ${v.example ? '<p class="tb-example">Datos de ejemplo: este video es una muestra para probar la página.</p>' : ''}
  <div class="tb-player">
    <video id="tb-v" controls playsinline preload="metadata" poster="${media(v, 'jpg')}">
      <source src="${media(v, 'mp4')}" type="video/mp4">
      <track kind="subtitles" src="${media(v, 'vtt')}" srclang="es" label="Español" default>
    </video>
  </div>
  <div class="tb-lesson">
    ${prev ? `<a class="tb-iconbtn" href="${urlOf(prev)}" data-prev aria-label="Video anterior: ${esc(prev.title)}" title="${esc(prev.title)}">←</a>` : '<span class="tb-iconbtn" aria-hidden="true"></span>'}
    <span>Lección ${pos} de ${secVids.length} · ${esc(sec.title)}</span>
    ${next ? `<a class="tb-iconbtn" href="${urlOf(next)}" data-next aria-label="Video siguiente: ${esc(next.title)}" title="${esc(next.title)}">→</a>` : '<span class="tb-iconbtn" aria-hidden="true"></span>'}
    <label class="tb-auto"><input type="checkbox" id="tb-auto"> Reproducción automática</label>
  </div>
  <h1>${esc(v.title)}</h1>
  <p class="tb-meta">Publicado el <time datetime="${v.published}">${fecha(v.published)}</time> · ${mmss(v.duration)} <button class="tb-btn tb-small" data-seen-toggle aria-pressed="false">Marcar como visto</button></p>
  <p class="tb-desc">${esc(v.description)}</p>
  <div class="tb-actions">
    <button class="tb-btn tb-secondary" data-share>Compartir</button>
    <button class="tb-btn" data-share-time>Copiar enlace en este minuto</button>
    <a class="tb-btn" href="${media(v, 'mp4')}" download="${v.file}.mp4">Descargar</a>
    <button class="tb-btn" data-report>Reportar un problema</button>
    <span class="tb-vote" aria-label="¿Te sirvió este video?">
      <span>¿Te sirvió?</span>
      <button class="tb-iconbtn" data-vote="up" aria-label="Sí, me sirvió"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0 4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.1 21H7"/></svg></button>
      <button class="tb-iconbtn" data-vote="down" aria-label="No me sirvió"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:rotate(180deg)"><path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0 4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.1 21H7"/></svg></button>
    </span>
  </div>
  <form class="tb-comment" hidden>
    <label for="tb-tipo">¿Qué pasó?</label>
    <select id="tb-tipo"><option>No se entiende</option><option>Falta información</option><option>Está desactualizado</option><option>No coincide con mi pantalla</option><option>Otro</option></select>
    <label for="tb-min">¿En qué minuto?</label>
    <input id="tb-min" inputmode="numeric" pattern="\\d{1,2}:\\d{2}" placeholder="0:00" maxlength="5">
    <label for="tb-c">Contanos un poco más</label>
    <textarea id="tb-c" maxlength="1000" rows="3"></textarea>
    <button class="tb-btn tb-primary" type="submit">Enviar</button>
  </form>
  <section class="tb-admin-fb" hidden><h2>Feedback de este video <small>(solo administradores)</small></h2><div></div></section>
  <div class="tb-cols">
    <section><h2>Capítulos</h2><ol class="tb-chapters">${chapters}</ol></section>
    ${next ? `<section><h2>Video siguiente</h2>${card(next)}</section>` : ''}
  </div>
  <section class="tb-transcript"><h2>Transcripción</h2>${transcript}</section>
</article>`;
  return shell(h, v.id, main);
}

// ---------- sección, puesto, inicio ----------
function sectionPage(s) {
  const vids = videosBySection.get(s.id);
  const planned = db.plan.filter((p) => p.section === s.id);
  const canonical = `${BASE}/${s.id}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${s.title} · ${site.name}`, description: s.description, url: canonical,
    hasPart: vids.filter(indexable).map((v) => ({ '@type': 'VideoObject', name: v.title, url: BASE + urlOf(v) })),
  };
  const h = head({ title: `${s.title} · ${site.name}`, description: s.description, canonical, noindex: !vids.some(indexable), extra: jsonLd(ld) });
  const main = `<header class="tb-hero"><h1>${esc(s.title)}</h1><p>${esc(s.description)}</p>${vids.length ? `<div class="tb-progress" data-prog-sec="${s.id}"><span class="tb-bar"><i></i></span><small></small></div>` : ''}</header>
<div class="tb-grid">${vids.map(card).join('')}</div>
${planned.length ? `<h2>Próximamente</h2><ul class="tb-plan">${planned.map((p) => `<li>${esc(p.title)}</li>`).join('')}</ul>` : ''}
${!vids.length && !planned.length ? '<p>Todavía no hay videos en esta sección.</p>' : ''}`;
  return shell(h, 'sec:' + s.id, main);
}

function rolePage(r) {
  const vids = r.videos.map((id) => byId.get(id));
  const canonical = `${BASE}/puesto/${r.id}`;
  const h = head({ title: `Recorrido para ${r.title} · ${site.name}`, description: r.description, canonical, noindex: !SHOW_ROLES || !vids.some(indexable) });
  const main = `<header class="tb-hero"><p class="tb-path">Aprende según tu puesto</p><h1>${esc(r.title)}</h1><p>${esc(r.description)}</p></header>
${vids.length ? `<ol class="tb-route">${vids.map((v) => `<li>${card(v)}</li>`).join('')}</ol>` : '<p>Este recorrido todavía no tiene videos.</p>'}`;
  return shell(h, 'role:' + r.id, main);
}

function homePage() {
  const canonical = BASE + '/';
  const ld = {
    '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: canonical, inLanguage: site.lang,
    potentialAction: { '@type': 'SearchAction', target: `${canonical}?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  };
  const h = head({ title: `${site.name} · Videos para aprender a usar ${site.product}`, description: site.description, canonical, og: { image: BASE + '/logo.png' }, extra: jsonLd(ld) });
  const latest = [...db.videos].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 6);
  const main = `<header class="tb-hero"><h1>${esc(site.tagline)}</h1><p>${esc(site.description)}</p></header>
${SHOW_ROLES ? `<h2>Aprende según tu puesto</h2>
<div class="tb-roles-grid">${db.roles.map((r) => `<a class="tb-role" href="/puesto/${r.id}"><strong>${esc(r.title)}</strong><span>${esc(r.description)}</span><small>${nVideos(r.videos.length)}</small></a>`).join('')}</div>
` : ''}<h2>Últimos videos</h2>
<div class="tb-grid">${latest.map(card).join('')}</div>
${db.groups.map((g) => `<h2>${esc(g.id === 'presentacion' ? 'Empezá por acá' : g.title)}</h2>
<div class="tb-roles-grid">${g.sections.map((sid) => { const s = sections.get(sid); return `<a class="tb-role" href="/${sid}"><strong>${esc(s.title)}</strong><span>${esc(s.description)}</span><small data-prog-card="${sid}">${nVideos(videosBySection.get(sid).length)}</small></a>`; }).join('')}</div>`).join('\n')}`;
  return shell(h, null, main);
}

function notFound() {
  const h = head({ title: `Página no encontrada · ${site.name}`, description: site.description, canonical: BASE + '/404', noindex: true });
  return shell(h, null, `<header class="tb-hero"><h1>No encontramos esta página</h1><p>Puede que el video haya cambiado de lugar. Usá el buscador o volvé al <a href="/">inicio</a>.</p></header>`);
}

// ---------- archivos para buscadores y agentes ----------
function sitemap() {
  const pub = db.videos.filter(indexable);
  const latest = (list) => list.map((v) => v.published).sort().pop();
  const urls = [`<url><loc>${BASE}/</loc>${pub.length ? `<lastmod>${latest(pub)}</lastmod>` : ''}</url>`];
  for (const sid of sectionOrder) {
    const vids = videosBySection.get(sid).filter(indexable);
    if (vids.length) urls.push(`<url><loc>${BASE}/${sid}</loc><lastmod>${latest(vids)}</lastmod></url>`);
  }
  if (SHOW_ROLES) for (const r of db.roles) if (r.videos.some((id) => indexable(byId.get(id)))) urls.push(`<url><loc>${BASE}/puesto/${r.id}</loc></url>`);
  for (const v of pub) {
    urls.push(`<url><loc>${BASE}${urlOf(v)}</loc><lastmod>${v.published}</lastmod><video:video>
  <video:thumbnail_loc>${esc(abs(media(v, 'jpg')))}</video:thumbnail_loc>
  <video:title>${esc(v.title)}</video:title>
  <video:description>${esc(v.description)}</video:description>
  <video:content_loc>${esc(abs(media(v, 'mp4')))}</video:content_loc>
  <video:duration>${Math.round(v.duration)}</video:duration>
  <video:publication_date>${v.published}T09:00:00-03:00</video:publication_date>
</video:video></url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urls.join('\n')}
</urlset>
`;
}

function llms() {
  const pub = db.videos.filter(indexable);
  let out = `# ${site.name}\n\n> ${site.description}\n\nCada video dura dos minutos o menos y tiene página propia con transcripción completa y capítulos. Para abrir un video en un minuto exacto, agrega ?t=SEGUNDOS a su dirección.\n\n${site.links.ayudaEscrita ? `- Ayuda escrita: ${site.links.ayudaEscrita}\n` : ''}- Mesa de ayuda: ${site.links.soporte}\n- Transcripciones completas: ${BASE}/llms-full.txt\n`;
  for (const sid of sectionOrder) {
    const vids = videosBySection.get(sid).filter(indexable);
    if (!vids.length) continue;
    out += `\n## ${sections.get(sid).title}\n\n` + vids.map((v) => `- [${v.title}](${BASE}${urlOf(v)}): ${v.description}`).join('\n') + '\n';
  }
  if (!pub.length) out += '\nTodavía no hay videos publicados.\n';
  return out;
}

function llmsFull() {
  return db.videos.filter(indexable).map((v) => `# ${v.title}\n\nDirección: ${BASE}${urlOf(v)}\nRuta en ${site.product}: ${v.path.join(' › ')}\nDuración: ${mmss(v.duration)}\n\n${v.description}\n\n## Capítulos\n${v.chapters.map((c) => `- ${mmss(c.t)} ${c.title}`).join('\n')}\n\n## Transcripción\n${v.transcript.map((l) => `[${mmss(l.t)}] ${l.text}`).join('\n')}\n`).join('\n---\n\n') || 'Todavía no hay videos publicados.\n';
}

// ---------- salida ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
copyDir(path.join(ROOT, 'static'), OUT);
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'src/styles.css'), path.join(OUT, 'assets/styles.css'));
fs.copyFileSync(path.join(ROOT, 'src/app.js'), path.join(OUT, 'assets/app.js'));

write('index.html', homePage());
write('404.html', notFound());
for (const s of db.sections) write(`${s.id}.html`, sectionPage(s));
for (const r of db.roles) write(`puesto/${r.id}.html`, rolePage(r));
for (const v of db.videos) {
  write(`${v.section}/${v.slug}.html`, videoPage(v));
  for (const ext of ['mp4', 'jpg', 'vtt']) {
    if (!fs.existsSync(path.join(OUT, media(v, ext)))) console.warn(`AVISO: falta ${media(v, ext)}`);
  }
}

// Botón de ayuda dentro de Tabbi: /go/<pantalla> lleva al video que corresponde.
const screens = {};
for (const v of db.videos) for (const sc of v.screens || []) screens[sc] = urlOf(v);
for (const [sc, url] of Object.entries(screens)) {
  write(`go/${sc}/index.html`, `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}${url}"><meta http-equiv="refresh" content="0;url=${url}"><script>location.replace(${JSON.stringify(url)}+location.search)</script><a href="${url}">Ir al video</a>`);
}
// Direcciones de la ayuda anterior: redirigen solo si no hay una página nueva en ese lugar.
let legacyCount = 0;
for (const [from, to] of Object.entries(legacy)) {
  const rel = from.replace(/^\/|\/$/g, '') + '.html';
  if (fs.existsSync(path.join(OUT, rel))) continue;
  write(rel, `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}${to}"><meta http-equiv="refresh" content="0;url=${to}"><script>location.replace(${JSON.stringify(to)})</script><a href="${to}">La ayuda se mudó aquí</a>`);
  legacyCount++;
}
write('pantallas.json', JSON.stringify(screens, null, 2));

// Índice para el buscador del navegador (incluye transcripciones).
write('search.json', JSON.stringify(db.videos.map((v) => ({
  id: v.id, url: urlOf(v), title: v.title, path: v.path.join(' › '), duration: v.duration,
  text: v.description + ' ' + v.transcript.map((l) => l.text).join(' '),
  lines: v.transcript,
}))));

// Datos para Abbi, el agente de tabbi.tech: los consume api/abbi.js (fuera de public, no se publica como archivo).
{
  const abs = (u) => (/^https?:/.test(u) ? u : BASE + u);
  const groupOf = (sid) => db.groups.find((g) => g.sections.includes(sid));
  const preguntas = fs.existsSync('data/preguntas.json') ? read('data/preguntas.json') : {};
  const out = {
    generated: new Date().toISOString(),
    site: { name: site.name, url: BASE, support: site.links.soporte || null },
    sections: db.sections.filter((s) => videosBySection.get(s.id)?.length).map((s) => ({
      id: s.id, title: s.title, group: groupOf(s.id)?.title || null, description: s.description || '',
      url: `${BASE}/${s.id}`, videos: videosBySection.get(s.id).map((v) => v.id),
    })),
    videos: ordered.map((v) => ({
      id: v.id, title: v.title, description: v.description,
      section: { id: v.section, title: sections.get(v.section).title }, group: groupOf(v.section)?.title || null,
      url: BASE + urlOf(v), video: abs(media(v, 'mp4')), poster: abs(media(v, 'jpg')), subtitles: abs(media(v, 'vtt')),
      duration: v.duration, published: v.published, questions: preguntas[v.id] || [],
      chapters: v.chapters.map((c) => ({ t: c.t, title: c.title, url: `${BASE}${urlOf(v)}?t=${Math.floor(c.t)}` })),
      transcript: v.transcript.map((l) => ({ t: l.t, text: l.text })),
    })),
  };
  fs.mkdirSync(path.join(process.cwd(), 'api/_data'), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), 'api/_data/abbi.json'), JSON.stringify(out));
}

write('sitemap.xml', sitemap());
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /go/\n\nSitemap: ${BASE}/sitemap.xml\n`);
write('llms.txt', llms());
write('llms-full.txt', llmsFull());

console.log(`Listo: ${db.videos.length} videos (${db.videos.filter(indexable).length} indexables), ${db.sections.length} secciones, ${db.roles.length} puestos, ${Object.keys(screens).length} pantallas, ${legacyCount} direcciones viejas redirigidas.`);
