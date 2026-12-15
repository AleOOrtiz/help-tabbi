# help.tabbi.tech — Cómo publicarla igual que ayuda.suitezeus.com

Estas instrucciones sirven para Claude o para una persona en el proyecto de Tabbi. Replican la infraestructura de la ayuda de Zeus: GitHub, Vercel, el dominio, la base de feedback y la clave de administrador.

En esta carpeta van dos archivos listos para reusar:
- `api/feedback.js`: la función de votos (manitos) y comentarios, ya adaptada a Tabbi. La clave de administrador se lee de una variable de entorno, no del código.
- `vercel.json`: la caché de 1 día para videos y audios.

---

## 1. Estructura del repositorio

```
help-tabbi/
├─ api/
│  └─ feedback.js         ← el de esta carpeta
├─ public/
│  ├─ index.html          ← la página (HTML, CSS y JS en un solo archivo)
│  ├─ favicon.svg
│  ├─ logo.png            ← para la vista previa al compartir
│  ├─ v/                  ← videos (.mp4) y pósters (.jpg)
│  └─ a/                  ← audios de prueba (.mp3), opcional
├─ vercel.json            ← el de esta carpeta
```

No hace falta framework ni paso de compilación. Vercel sirve `public/` tal cual y convierte `api/` en funciones.

---

## 2. GitHub

1. Crear un repositorio **privado**, por ejemplo `help-tabbi`, en la cuenta AleOOrtiz o en la de la organización.
2. Subir la estructura del punto 1.
3. **Cada commit debe pesar como máximo unos 16 MB.** Los más grandes fallan en la subida por la web de GitHub. Los videos se suben de a pocos.
4. Opcional: agregar colaboradores en Settings › Collaborators.

---

## 3. Vercel

1. En vercel.com › **Add New › Project**, importar el repositorio `help-tabbi`. Puede ir en el mismo equipo que Zeus («alejandroo-tradeticcom's projects»).
2. Configuración del proyecto:
   - **Framework Preset:** Other.
   - **Build Command:** vacío.
   - **Output Directory:** `public`.
3. **Deploy.** Queda publicado en una dirección del tipo `help-tabbi.vercel.app`.
4. A partir de ahí, cada commit en `main` se publica solo en un minuto.

---

## 4. Dominio help.tabbi.tech

1. En Vercel › proyecto › **Settings › Domains**, agregar `help.tabbi.tech`. Vercel muestra el registro DNS que espera.
2. En el proveedor DNS de `tabbi.tech` (en Zeus es Cloudflare; confirmar dónde está el de Tabbi), crear:
   - **Tipo:** CNAME
   - **Nombre:** `help`
   - **Destino:** `cname.vercel-dns.com`
   - **En Cloudflare:** proxy **desactivado** (nube gris, «DNS only»). Con el proxy activo, Vercel no puede emitir el certificado.
3. Esperar a que Vercel marque el dominio como **Valid Configuration**. El certificado HTTPS se emite solo.

---

## 5. Base de feedback (votos y comentarios)

1. En Vercel › proyecto › **Storage › Create Database**, elegir **Upstash for Redis** (Marketplace), plan gratuito. Crear una base nueva para Tabbi, por ejemplo `tabbi-help-db`, y no compartir la de Zeus.
2. **Conectarla al proyecto** con prefijo de variables **`KV`**. Se crean solas `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. **Redeploy** para que la función tome las variables.
4. Verificar: abrir `https://help.tabbi.tech/api/feedback`. Tiene que responder `{"ok":null}`. Si responde `db_not_connected`, la base no quedó conectada.

**Cómo la usa la página:**
- `GET /api/feedback?id=<dispositivo>&vid=<video>` devuelve el voto de ese dispositivo.
- `POST /api/feedback` con `{"t":"vote","id","vid","ok":true|false|null}` guarda un voto.
- `POST /api/feedback` con `{"t":"report","id","vid","title","tipo","min","msg"}` guarda un comentario.
- `GET /api/feedback?admin=1` con el encabezado `x-admin-key: <clave>` devuelve el resumen completo. Solo funciona con la clave de administrador.

---

## 6. Clave de administrador

Protege el botón de Herramientas y la vista de Feedback.

1. Elegir una clave, por ejemplo `tabbi-` seguido de 12 caracteres al azar. **No usar la de Zeus.**
2. Calcular su sha256:
   - Mac/Linux: `printf '%s' 'LA-CLAVE' | shasum -a 256`
3. En Vercel › proyecto › **Settings › Environment Variables**, crear `ADMIN_HASH` con ese valor (los 64 caracteres) para Production y Preview. Redeploy.
4. La clave en sí no va al repositorio ni a ningún documento compartido; se pasa en persona a quien la necesite.

---

## 7. La página (`public/index.html`)

Partir del `index.html` de Zeus (repositorio `AleOOrtiz/zeus-capacitacion`, `public/index.html`) y cambiar:

- **Marca:**
  - colores (las variables `--cyan`, `--cyan2`, `--fg` y similares en `:root`, para claro y oscuro) al naranja de Tabbi;
  - tipografía;
  - logo del encabezado y `favicon.svg`.
- **Textos:** título, descripción, etiquetas `og:` (con `https://help.tabbi.tech`) y la frase de cierre.
- **Datos:**
  - `MENU`: secciones y videos de Tabbi.
  - `DATA`: transcripciones y capítulos.
  - `ROLES`: recorridos por puesto (mozo, cajero, encargado, cocina…).
  - `PLAN`: temas con guion y todavía sin video.
  - `PRODS` y `PLOGO`: solo si se muestran otros productos de la familia.
- **Enlaces:**
  - enlace de novedades a `update.tabbi.tech` (si se usa);
  - botón Herramientas a la página de herramientas de Tabbi;
  - `BASE` y las llamadas a `/api/feedback` (son relativas, funcionan solas).
- **Presentador:** donde la página nombra a Cande y Agustín, poner el presentador de Tabbi.
- **Llave de almacenamiento local:** cambiar los prefijos `zs-` (por ejemplo `zs-voter`, `zs-adm`) por `tb-` para que no se mezclen si alguien usa las dos ayudas en el mismo navegador.

**Detalles técnicos que ya están resueltos en el `index.html` de Zeus; no sacarlos:**
- **Safari:** desbloqueo del autoplay con un clip mudo de 0,3 s (`UNLOCK`) y `src` asignado en el momento del clic.
- **Pósters:** hacerlos desde la versión de cada video **sin** subtítulos quemados, al segundo 1,5.
- **Fundido de entrada** de 0,4 s en cada video:
  `ffmpeg -i in.mp4 -vf "fade=t=in:st=0:d=0.4" -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -c:a copy -movflags +faststart out.mp4`

---

## 8. Hacerla visible desde el primer día (lo que a Zeus le falta)

La de Zeus usa una sola página con `#` y Google no la indexa. En Tabbi conviene hacerlo bien desde el inicio:

1. **Una página por video** con dirección limpia (`help.tabbi.tech/mesas/abrir-una-mesa`). El HTML de cada una trae título, descripción, capítulos y transcripción; se puede generar con un script desde los mismos datos de `MENU` y `DATA`.
2. **Marcado `VideoObject`** (JSON-LD) en cada página: nombre, descripción, miniatura, duración, fecha de subida, `contentUrl` y capítulos (`hasPart` con `Clip`).
3. **`sitemap.xml`** con todas las páginas y **`robots.txt`** que lo apunte.
4. **`llms.txt`** en la raíz: índice en texto de todos los videos con su enlace y un resumen, para ChatGPT, Claude, Perplexity y otros agentes.
5. **Google Search Console:** agregar `help.tabbi.tech`, verificar con un registro TXT en el DNS y enviar el sitemap. Importarlo después en **Bing Webmaster Tools**.
6. **YouTube:** subir los mismos videos a un canal de Tabbi con capítulos, subtítulos y enlace a su página de ayuda.

---

## 9. Comprobación final

- [ ] `https://help.tabbi.tech` abre con candado (HTTPS) y la marca de Tabbi.
- [ ] Un video arranca solo en Chrome y en Safari (Mac y iPhone).
- [ ] La manito para abajo abre el comentario, y el comentario aparece en Herramientas › Feedback con la clave.
- [ ] `/api/feedback` responde `{"ok":null}`.
- [ ] Compartir un video por WhatsApp muestra la vista previa con imagen.
- [ ] `sitemap.xml`, `robots.txt` y `llms.txt` responden.
- [ ] El sitemap está enviado en Search Console.
