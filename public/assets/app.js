// Ayuda Tabbi — comportamiento en el navegador. Sin dependencias.
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } },
  };
  const toast = (msg) => {
    const t = document.createElement('div');
    t.className = 'tb-toast'; t.textContent = msg; t.setAttribute('role', 'status');
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  };
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------- tema ----------
  $('#tb-theme')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    store.set('tb-theme', next); try { localStorage.setItem('tb-theme', next); } catch (e) {}
  });

  // ---------- menú en móvil ----------
  const navEl = $('#tb-nav');
  $('.tb-menu-toggle')?.addEventListener('click', (e) => {
    const open = navEl.classList.toggle('tb-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  // ---------- vistos y nuevos ----------
  const seen = store.get('tb-seen', {});
  const NEW_DAYS = 30;
  const now = Date.now();
  $$('[data-vid]').forEach((el) => {
    const id = el.dataset.vid;
    if (seen[id]) el.classList.add('tb-seen');
    else if (el.dataset.pub && (now - Date.parse(el.dataset.pub)) / 864e5 <= NEW_DAYS) el.classList.add('tb-new');
  });

  // ---------- reproductor ----------
  const article = $('.tb-video');
  const video = $('#tb-v');
  if (article && video) {
    const id = article.dataset.id;
    const parseT = () => {
      const q = new URLSearchParams(location.search).get('t') || (location.hash.match(/t=([\dms:]+)/) || [])[1];
      if (!q) return 0;
      if (/^\d+$/.test(q)) return +q;
      if (/^\d+:\d{1,2}$/.test(q)) { const [m, s] = q.split(':'); return +m * 60 + +s; }
      const m = q.match(/(?:(\d+)m)?(?:(\d+)s)?/);
      return (+(m[1] || 0)) * 60 + (+(m[2] || 0));
    };
    const seek = (t, play) => {
      const go = () => { video.currentTime = t; if (play) video.play().catch(() => {}); };
      if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true });
    };
    const start = parseT();
    if (start) seek(start, false);

    $$('[data-t]', article).forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      seek(+a.dataset.t, true);
      history.replaceState(null, '', `?t=${a.dataset.t}`);
      video.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));

    // resaltar capítulo y línea de transcripción actuales
    const chapters = $$('.tb-chapters a');
    const lines = $$('.tb-transcript p');
    const times = (els) => els.map((el) => +((el.matches('[data-t]') ? el : el.querySelector('[data-t]')).dataset.t));
    const cT = times(chapters), lT = times(lines);
    const mark = (els, ts, t) => { let i = -1; ts.forEach((x, k) => { if (t >= x) i = k; }); els.forEach((el, k) => el.classList.toggle('tb-on', k === i)); };
    video.addEventListener('timeupdate', () => { mark(chapters, cT, video.currentTime); mark(lines, lT, video.currentTime); });

    // marcar como visto a partir del 60 %
    video.addEventListener('timeupdate', function onT() {
      if (video.duration && video.currentTime / video.duration > 0.6) {
        seen[id] = Date.now(); store.set('tb-seen', seen); video.removeEventListener('timeupdate', onT);
      }
    });

    // compartir
    const canonical = $('link[rel=canonical]').href;
    $('[data-share]')?.addEventListener('click', async () => {
      if (navigator.share) { try { await navigator.share({ title: article.dataset.title, url: canonical }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      await navigator.clipboard.writeText(canonical); toast('Enlace copiado');
    });
    $('[data-share-time]')?.addEventListener('click', async () => {
      const t = Math.floor(video.currentTime || 0);
      await navigator.clipboard.writeText(t ? `${canonical}?t=${t}` : canonical);
      toast(t ? `Enlace copiado en ${mmss(t)}` : 'Enlace copiado');
    });

    // votos y comentarios (api/feedback.js: un voto por dispositivo y video)
    const devId = (() => { let d = store.get('tb-voter', ''); if (!/^[a-zA-Z0-9-]{8,64}$/.test(d)) { d = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12)); store.set('tb-voter', d); } return d; })();
    const form = $('.tb-comment');
    let current = null;
    const post = (body) => fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: devId, vid: id, ...body }) }).then((r) => r.ok).catch(() => false);
    const paint = () => $$('[data-vote]').forEach((b) => b.setAttribute('aria-pressed', String(current === (b.dataset.vote === 'up'))));
    fetch(`/api/feedback?id=${encodeURIComponent(devId)}&vid=${encodeURIComponent(id)}`).then((r) => r.json()).then((j) => { current = j.ok; paint(); }).catch(() => {});
    $$('[data-vote]').forEach((b) => b.addEventListener('click', async () => {
      const want = b.dataset.vote === 'up';
      current = current === want ? null : want; paint();
      post({ t: 'vote', ok: current });
      if (current === false) { form.hidden = false; $('#tb-c').focus(); } else { form.hidden = true; if (current) toast('¡Gracias!'); }
    }));
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#tb-c').value.trim();
      if (!msg) return;
      const ok = await post({ t: 'report', title: article.dataset.title, tipo: $('#tb-tipo').value, min: mmss(video.currentTime || 0), msg });
      form.hidden = true; $('#tb-c').value = '';
      toast(ok ? 'Gracias, lo vamos a revisar' : 'No se pudo enviar. Prueba más tarde.');
    });
  }

  // ---------- buscador (títulos, rutas y transcripciones) ----------
  const q = $('#tb-q'), box = $('#tb-results');
  let index = null;
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const load = () => index || (index = fetch('/search.json').then((r) => r.json()).then((d) => d.map((v) => ({ ...v, _t: norm(v.title + ' ' + v.path), _x: norm(v.text) }))));
  const highlight = (text, terms) => {
    let out = escHtml(text);
    terms.forEach((t) => {
      const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      out = out.replace(re, '<mark>$1</mark>');
    });
    return out;
  };
  async function search(term) {
    const terms = norm(term).split(/\s+/).filter((t) => t.length > 1);
    if (!terms.length) { box.hidden = true; return; }
    const data = await load();
    const hits = data.map((v) => {
      let score = 0;
      for (const t of terms) { if (v._t.includes(t)) score += 3; else if (v._x.includes(t)) score += 1; else return null; }
      const line = v.lines.find((l) => terms.some((t) => norm(l.text).includes(t)));
      return { v, score, line };
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
    box.innerHTML = hits.length ? hits.map(({ v, line }) => {
      const href = line && line.t ? `${v.url}?t=${line.t}` : v.url;
      return `<a href="${href}" role="option"><strong>${highlight(v.title, terms)}</strong><small>${escHtml(v.path)} · ${mmss(v.duration)}</small>${line ? `<small>${mmss(line.t)} · ${highlight(line.text, terms)}</small>` : ''}</a>`;
    }).join('') : '<div class="tb-empty">Sin resultados. Prueba con otra palabra.</div>';
    box.hidden = false;
  }
  if (q) {
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => search(q.value), 120); });
    q.addEventListener('focus', () => { if (q.value) search(q.value); });
    q.addEventListener('keydown', (e) => {
      const items = $$('a', box); if (!items.length) return;
      let i = items.findIndex((a) => a.getAttribute('aria-selected') === 'true');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); i = e.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0);
        items.forEach((a, k) => a.setAttribute('aria-selected', String(k === i)));
      } else if (e.key === 'Enter') { e.preventDefault(); (items[i] || items[0]).click(); }
      else if (e.key === 'Escape') box.hidden = true;
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.tb-search')) box.hidden = true; });
    const initial = new URLSearchParams(location.search).get('q');
    if (initial) { q.value = initial; search(initial); q.focus(); }
  }

  // ---------- herramientas (solo administradores) ----------
  const modal = $('#tb-modal'), body = $('#tb-modal-body');
  const openModal = (html) => { body.innerHTML = html; modal.hidden = false; };
  modal?.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('.tb-close')) modal.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal && !modal.hidden) modal.hidden = true; });
  $('#tb-admin')?.addEventListener('click', () => {
    openModal(`<h2 id="tb-modal-title">Herramientas</h2><form id="tb-key"><input type="password" id="tb-k" placeholder="Clave de administrador" autocomplete="current-password"> <button class="tb-btn tb-primary">Ver feedback</button></form><div id="tb-fb"></div>`);
    let saved = ''; try { saved = sessionStorage.getItem('tb-adm') || ''; } catch (e) {} if (saved) $('#tb-k').value = saved;
    $('#tb-key').addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = $('#tb-k').value;
      const r = await fetch('/api/feedback?admin=1', { headers: { 'x-admin-key': key } }).catch(() => null);
      if (!r || !r.ok) { $('#tb-fb').innerHTML = '<p>Clave incorrecta o base de feedback sin conectar.</p>'; return; }
      try { sessionStorage.setItem('tb-adm', key); } catch (e) {}
      const d = await r.json();
      const vids = Object.entries(d.votes || {}).sort((a, b) => b[1].no - a[1].no);
      const votes = vids.length ? `<table><thead><tr><th>Video</th><th>👍</th><th>👎</th></tr></thead><tbody>${vids.map(([v, c]) => `<tr><td>${escHtml(v)}</td><td>${c.si}</td><td>${c.no}</td></tr>`).join('')}</tbody></table>` : '<p>Todavía no hay votos.</p>';
      const reps = (d.reports || []).length ? `<table><thead><tr><th>Video</th><th>Tipo</th><th>Min.</th><th>Comentario</th><th>Fecha</th></tr></thead><tbody>${d.reports.map((x) => `<tr><td>${escHtml(x.title || x.vid)}</td><td>${escHtml(x.tipo)}</td><td>${escHtml(x.min)}</td><td>${escHtml(x.msg)}</td><td>${new Date(x.at).toLocaleDateString('es')}</td></tr>`).join('')}</tbody></table>` : '<p>Todavía no hay comentarios.</p>';
      $('#tb-fb').innerHTML = `<h3>Votos</h3>${votes}<h3>Comentarios</h3>${reps}`;
    });
  });
})();
