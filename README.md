# help-tabbi

Ayuda en video de Tabbi, publicada en **https://help.tabbi.tech**. Sigue la misma infraestructura que ayuda.suitezeus.com (ver `INSTRUCCIONES.md`): GitHub privado, Vercel sin framework, `public/` servido tal cual, `api/feedback.js` con Upstash y clave de administrador por `ADMIN_HASH`.

## Qué se sube y qué no se toca

```
help-tabbi/
├─ api/feedback.js        ← votos y comentarios (el mismo esquema que Zeus)
├─ public/                ← LO QUE SIRVE VERCEL (generado, se sube al repo)
│  ├─ index.html, 404.html, <sección>.html, <sección>/<video>.html, puesto/…
│  ├─ favicon.svg, logo.png
│  ├─ v/                  ← videos .mp4, pósters .jpg y subtítulos .vtt
│  ├─ a/                  ← audios de prueba .mp3 (opcional)
│  └─ sitemap.xml, robots.txt, llms.txt, llms-full.txt, search.json, pantallas.json
├─ vercel.json            ← caché de v/ y a/ + direcciones limpias
├─ data/                  ← site.json, videos.json (menú, transcripciones, puestos, plan), legacy.json
├─ src/                   ← styles.css y app.js de la página
├─ static/                ← se copia tal cual a public/ (favicon, logo, v/, a/)
└─ scripts/build.mjs      ← arma public/ a partir de data/, src/ y static/
```

En Vercel: **Framework Preset Other, Build Command vacío, Output Directory `public`**, igual que Zeus.

## Diferencias con la página de Zeus (a propósito, punto 8 de las instrucciones)

- **Una página por video** con dirección limpia (`/mesas/abrir-una-mesa`), en lugar de una sola página con `#`. Cada una trae título, descripción, capítulos, transcripción y marcado `VideoObject`. Por eso `vercel.json` suma `"cleanUrls": true`.
- `sitemap.xml` (con extensión de video), `robots.txt` y `llms.txt` se generan solos.
- Los datos (`MENU`, `DATA`, `ROLES`, `PLAN`) viven en `data/videos.json` en lugar de dentro del HTML; `scripts/build.mjs` arma todas las páginas.
- El botón de ayuda dentro de Tabbi usa `/go/<id-de-pantalla>` (equivale a `ZMAP`).
- Las direcciones de la ayuda escrita anterior (WordPress) redirigen a su sección: `data/legacy.json`.
- Prefijos de almacenamiento local `tb-` (`tb-voter`, `tb-adm`, `tb-seen`, `tb-theme`).

## Publicar un video nuevo

1. Copiar `<id>.mp4`, `<id>.jpg` (póster sin subtítulos quemados, segundo 1,5) y `<id>.vtt` a `static/v/`.
2. Agregar su entrada en `data/videos.json` (la entrega el skill `tabbi-video-avatar`) y sacarlo de `plan`.
3. `npm run build` (Node 20 o más; sin dependencias). Revisar en local con `npm run dev` → http://localhost:4173.
4. Commit de `static/`, `data/` y `public/` en commits de hasta ~16 MB. Vercel publica solo.

Antes de publicar el primer video real: **borrar los dos videos de ejemplo** (`"example": true`) de `data/videos.json` y sus archivos de `static/v/`.

## Pendientes de marca

- `static/favicon.svg` y `static/img/logo-tabbi.svg` son provisorios: reemplazarlos por el isotipo y el logo oficiales.
- `static/logo.png` (vista previa al compartir) es provisorio, armado con los colores de Tabbi.
