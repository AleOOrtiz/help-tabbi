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

  // ---------- progreso por curso ----------
  const courses = {};
  $$('.tb-nav [data-prog-nav]').forEach((el) => {
    const sid = el.dataset.progNav;
    courses[sid] = $$('a[data-vid]', el.closest('details')).map((a) => ({ id: a.dataset.vid, dur: +a.dataset.dur || 0 }));
  });
  const progOf = (sid) => {
    const list = courses[sid] || [];
    const done = list.filter((x) => seen[x.id]).length;
    const left = Math.ceil(list.filter((x) => !seen[x.id]).reduce((a, x) => a + x.dur, 0) / 60);
    return { done, n: list.length, left };
  };
  const paintProgress = () => {
    $$('[data-vid]').forEach((el) => el.classList.toggle('tb-seen', !!seen[el.dataset.vid]));
    $$('[data-prog-nav]').forEach((el) => {
      const p = progOf(el.dataset.progNav);
      el.textContent = p.done ? `${p.done}/${p.n}` : `${p.n}`;
      el.title = `${p.done} de ${p.n} videos vistos`;
      el.classList.toggle('tb-done', p.n > 0 && p.done === p.n);
    });
    $$('[data-prog-card]').forEach((el) => {
      const p = progOf(el.dataset.progCard); if (!p.n) return;
      el.textContent = p.done === p.n ? 'Completo' : `${p.done} de ${p.n} vistos · quedan ${p.left} min`;
    });
    $$('[data-prog-sec]').forEach((el) => {
      const p = progOf(el.dataset.progSec); if (!p.n) return;
      $('i', el).style.width = `${Math.round((p.done / p.n) * 100)}%`;
      $('small', el).textContent = p.done === p.n ? (p.n === 1 ? 'Ya viste el video de este curso' : `Completaste los ${p.n} videos de este curso`) : `${p.done} de ${p.n} videos vistos · quedan ${p.left} min`;
    });
  };
  paintProgress();

  // ---------- ventana ----------
  const modal = $('#tb-modal'), mbody = $('#tb-modal-body');
  const openModal = (html) => { mbody.innerHTML = html; modal.hidden = false; };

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

    // visto: automático a partir del 60 % o con el botón
    const seenBtn = $('[data-seen-toggle]');
    const paintSeen = () => { if (!seenBtn) return; const on = !!seen[id]; seenBtn.setAttribute('aria-pressed', String(on)); seenBtn.textContent = on ? 'Visto' : 'Marcar como visto'; };
    const setSeen = (on) => { if (on) seen[id] = Date.now(); else delete seen[id]; store.set('tb-seen', seen); paintSeen(); paintProgress(); };
    paintSeen();
    seenBtn?.addEventListener('click', () => setSeen(!seen[id]));
    video.addEventListener('timeupdate', function onT() {
      if (video.duration && video.currentTime / video.duration > 0.6) { if (!seen[id]) setSeen(true); video.removeEventListener('timeupdate', onT); }
    });

    // reproducción continua
    const auto = $('#tb-auto'), nextA = $('[data-next]'), prevA = $('[data-prev]');
    if (auto) { auto.checked = store.get('tb-auto', false); auto.addEventListener('change', () => store.set('tb-auto', auto.checked)); }
    video.addEventListener('ended', () => { if (auto?.checked && nextA) location.href = nextA.href + '?play=1'; });
    if (new URLSearchParams(location.search).get('play') === '1') video.play().catch(() => {});
    document.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || /input|textarea|select/i.test(e.target.tagName) || video === document.activeElement) return;
      if (e.key === 'ArrowRight' && e.shiftKey && nextA) location.href = nextA.href;
      if (e.key === 'ArrowLeft' && e.shiftKey && prevA) location.href = prevA.href;
    });

    // compartir
    const canonical = $('link[rel=canonical]').href;
    const NETS = [
      ['WhatsApp', (m, u) => `https://wa.me/?text=${encodeURIComponent(m)}`],
      ['Telegram', (m, u) => `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(m.replace(u, '').trim())}`],
      ['Facebook', (m, u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`],
      ['X', (m, u) => `https://x.com/intent/post?text=${encodeURIComponent(m)}`],
      ['LinkedIn', (m, u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}`],
      ['Email', (m, u) => `mailto:?subject=${encodeURIComponent(article.dataset.title)}&body=${encodeURIComponent(m)}`],
      ['Reddit', (m, u) => `https://www.reddit.com/submit?url=${encodeURIComponent(u)}&title=${encodeURIComponent(article.dataset.title)}`],
    ];
    $('[data-share]')?.addEventListener('click', () => {
      const t = Math.floor(video.currentTime || 0);
      openModal(`<h2 id="tb-modal-title">Compartir este video</h2>
<label class="tb-check"><input type="checkbox" id="tb-sh-t"${t ? '' : ' disabled'}> Empezar en ${mmss(t)}</label>
<label for="tb-sh-m">Mensaje</label>
<textarea id="tb-sh-m" rows="3" maxlength="600"></textarea>
<div class="tb-nets">${NETS.map(([n]) => `<button class="tb-btn" data-net="${n}">${n}</button>`).join('')}</div>
<div class="tb-nets"><button class="tb-btn tb-primary" data-sh-copy>Copiar mensaje</button><button class="tb-btn" data-sh-file>Enviar el video como archivo</button></div>`);
      const msgEl = $('#tb-sh-m'), tEl = $('#tb-sh-t');
      const url = () => (tEl.checked ? `${canonical}?t=${t}` : canonical);
      let last = canonical;
      msgEl.value = `Mira este video de la ayuda de Tabbi: ${article.dataset.title}\n${canonical}`;
      tEl.addEventListener('change', () => { const u = url(); msgEl.value = msgEl.value.includes(last) ? msgEl.value.replace(last, u) : `${msgEl.value.trim()}\n${u}`; last = u; });
      $$('[data-net]', mbody).forEach((b) => b.addEventListener('click', () => {
        const u = url(), m = msgEl.value.includes(u) ? msgEl.value : `${msgEl.value.trim()}\n${u}`;
        const href = NETS.find(([n]) => n === b.dataset.net)[1](m, u);
        if (href.startsWith('mailto:')) location.href = href; else window.open(href, '_blank', 'noopener,width=640,height=600');
      }));
      $('[data-sh-copy]', mbody).addEventListener('click', async () => { await navigator.clipboard.writeText(msgEl.value); toast('Mensaje copiado'); });
      $('[data-sh-file]', mbody).addEventListener('click', async (e) => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Preparando el video…';
        try {
          const blob = await fetch(article.dataset.mp4).then((r) => r.blob());
          const file = new File([blob], article.dataset.file, { type: 'video/mp4' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: article.dataset.title, text: msgEl.value });
          else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = article.dataset.file; a.click(); toast('Este navegador no envía archivos: se descargó el video'); }
        } catch (err) { if (err.name !== 'AbortError') toast('No se pudo preparar el video'); }
        b.disabled = false; b.textContent = 'Enviar el video como archivo';
      });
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
      if (current === false) openForm(); else { form.hidden = true; if (current) toast('Gracias por tu respuesta'); }
    }));
    const openForm = () => { form.hidden = false; $('#tb-min').value = mmss(video.currentTime || 0); $('#tb-c').focus(); };
    $('[data-report]')?.addEventListener('click', () => { video.pause(); openForm(); });
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#tb-c').value.trim();
      if (!msg) return;
      const ok = await post({ t: 'report', title: article.dataset.title, tipo: $('#tb-tipo').value, min: ($('#tb-min').value.trim() || mmss(video.currentTime || 0)).slice(0, 8), msg });
      form.hidden = true; $('#tb-c').value = '';
      toast(ok ? 'Gracias, lo vamos a revisar' : 'No se pudo enviar. Prueba más tarde.');
      if (ok) loadAdminFb();
    });

    // feedback de este video, visible para administradores en la misma página
    const adminBox = $('.tb-admin-fb');
    const loadAdminFb = async () => {
      let key = ''; try { key = sessionStorage.getItem('tb-adm') || ''; } catch (e) {}
      if (!key || !adminBox) return;
      const r = await fetch('/api/feedback?admin=1', { headers: { 'x-admin-key': key } }).catch(() => null);
      if (!r || !r.ok) return;
      const d = await r.json(), v = (d.votes || {})[id] || { si: 0, no: 0 }, reps = (d.reports || []).filter((x) => x.vid === id);
      $('div', adminBox).innerHTML = `<p>Me sirvió: ${v.si} · No me sirvió: ${v.no}</p>` + (reps.length ? `<table><thead><tr><th>Min.</th><th>Tipo</th><th>Comentario</th><th>Fecha</th></tr></thead><tbody>${reps.map((x) => `<tr><td>${x.min ? `<a href="?t=${escHtml(x.min)}" data-jump="${escHtml(x.min)}">${escHtml(x.min)}</a>` : ''}</td><td>${escHtml(x.tipo)}</td><td>${escHtml(x.msg)}</td><td>${new Date(x.at).toLocaleDateString('es')}</td></tr>`).join('')}</tbody></table>` : '<p>Sin comentarios para este video.</p>');
      $$('[data-jump]', adminBox).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const [m, s2] = a.dataset.jump.split(':'); seek(+m * 60 + +s2, true); video.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
      adminBox.hidden = false;
    };
    loadAdminFb();
    window.tbAdminFb = loadAdminFb;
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
      window.tbAdminFb && window.tbAdminFb();
      const d = await r.json();
      const vids = Object.entries(d.votes || {}).sort((a, b) => b[1].no - a[1].no);
      const votes = vids.length ? `<table><thead><tr><th>Video</th><th>Me sirvió</th><th>No me sirvió</th></tr></thead><tbody>${vids.map(([v, c]) => `<tr><td>${escHtml(v)}</td><td>${c.si}</td><td>${c.no}</td></tr>`).join('')}</tbody></table>` : '<p>Todavía no hay votos.</p>';
      const reps = (d.reports || []).length ? `<table><thead><tr><th>Video</th><th>Tipo</th><th>Min.</th><th>Comentario</th><th>Fecha</th></tr></thead><tbody>${d.reports.map((x) => `<tr><td>${escHtml(x.title || x.vid)}</td><td>${escHtml(x.tipo)}</td><td>${escHtml(x.min)}</td><td>${escHtml(x.msg)}</td><td>${new Date(x.at).toLocaleDateString('es')}</td></tr>`).join('')}</tbody></table>` : '<p>Todavía no hay comentarios.</p>';
      $('#tb-fb').innerHTML = `<h3>Votos</h3>${votes}<h3>Comentarios</h3>${reps}`;
    });
  });
})();

// Ayuda Tabbi: evita palabras solas en la última línea.
// Une las últimas palabras de cada texto con espacios que no se cortan, en todos los navegadores.
(function () {
  'use strict';
  const NB = '\u00A0';
  const SEL = 'h1, h2, .tb-hero p, .tb-desc, .tb-role strong, .tb-role span, .tb-role small, .tb-card-title, .tb-card-path, .tb-transcript p, .tb-chapters a, .tb-plan li, .tb-nav li a, .tb-nav li > span, .tb-progress small';
  const MIN = 10;  // largo mínimo de la última línea, en caracteres
  const MAX = 24;  // tope del bloque unido, para no desbordar columnas angostas

  const join = (text) => {
    const end = text.match(/\s*$/)[0];
    const words = text.slice(0, text.length - end.length).split(/ +/);
    if (words.length < 3) return text;
    let tail = words.pop();
    if (tail.includes(NB)) return text;                       // ya procesado
    let joined = false;
    while (words.length > 1 && (!joined || tail.length < MIN)) {
      const next = words[words.length - 1] + NB + tail;
      if (next.length > MAX) break;
      tail = next; words.pop(); joined = true;
    }
    return joined ? words.join(' ') + ' ' + tail + end : text;
  };

  const fix = () => document.querySelectorAll(SEL).forEach((el) => {
    const nodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.data.trim());
    const node = nodes[nodes.length - 1];
    if (!node) return;
    const out = join(node.data);
    if (out !== node.data) node.data = out;
  });

  fix();
  // app.js reescribe el progreso ("0 de 5 vistos…"): se vuelve a aplicar cuando cambia.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fix(); });
  }).observe(document.body, { childList: true, subtree: true });
})();
