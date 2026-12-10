# secalienta.com

App web para ver cómo ha cambiado un mismo día del año (mes + día) en una estación de AEMET, desde su primer registro (como muy pronto 1920) hasta hoy.

## Qué hace

- Mapa de estaciones de AEMET a pantalla completa, con buscador (⌘K o `/`) y opción "Usar mi ubicación".
- Para la estación y el día elegidos muestra:
  - Una frase resumen ("es X °C más cálido en … que en …").
  - Indicadores: cambio entre los primeros y los últimos años, tendencia por década, temperatura media, récord de calor del día y lluvia media.
  - Franjas climáticas (una barra por año, coloreada según la anomalía).
  - Gráfica anotada de temperatura media, con máximas y mínimas opcionales, y gráfica de lluvia.
  - Ficha de la estación y calidad de los datos.
  - Modo ampliado para analistas: estadísticas de la regresión, tabla por año y descarga en CSV.
- Los valores de cada año son la media de una ventana de ±7 días alrededor de la fecha (mínimo 10 días con dato), para reducir el ruido de un único día. La tabla incluye también los valores del día exacto.
- La URL guarda la estación y el día (`?estacion=3195&dia=10-13`), así que se puede compartir.

## Requisitos

- Node.js 18+ (para `fetch` nativo)

## Puesta en marcha

1. Instalar dependencias:

```bash
npm install
```

2. Configurar variables de entorno:

```bash
cp .env.example .env
```

3. Rellenar `AEMET_API_KEY` en `.env`.

4. Ejecutar en desarrollo:

```bash
npm run dev
```

5. Abrir en el navegador: http://localhost:3000

## Endpoints

- `GET /api/stations`: inventario de estaciones.
- `GET /api/stations/cached`: estaciones ya descargadas y si su histórico está completo.
- `GET /api/evolution/jobs/enqueue?station=XXXX&month=MM&day=DD`: devuelve el resultado al instante si está en caché; si no, encola la descarga y devuelve un `jobId`.
- `GET /api/evolution/jobs/:jobId`: estado, progreso, tiempo estimado y resultado parcial del trabajo.
- `GET /api/background`: búsquedas de histórico en segundo plano en curso.

Solo se aceptan estaciones que existan en el inventario de AEMET, para no gastar la cuota con indicativos inventados.

## Seguridad (variables opcionales)

- `FETCH_TIMEOUT_MS`: timeout para llamadas HTTP salientes a AEMET (por defecto `20000`).

## Descarga desde AEMET (variables opcionales)

- `AEMET_REQUEST_DELAY_MS`: pausa entre peticiones a AEMET para no agotar la cuota (por defecto `1000`).
- `EVOLUTION_JOB_RETENTION_MINUTES`: minutos que se conserva el estado de trabajos completados/fallidos.

## Rate limits (variables opcionales)

- `EVOLUTION_ENQUEUE_LIMIT_PER_MIN`: límite por minuto para `GET /api/evolution/jobs/enqueue`.
- `EVOLUTION_STATUS_LIMIT_PER_MIN`: límite por minuto para el estado de trabajos y `/api/background`.

## Caché local

- La caché se guarda en `.cache/` por defecto. Se puede cambiar con `CACHE_DIR`. **En producción debe apuntar a un disco/volumen persistente**: si el disco del servicio es efímero (Render, Railway, Heroku, Fly sin volumen…), la caché se borra en cada despliegue o reinicio y las estaciones dejan de aparecer en verde.
- AEMET solo admite rangos de 6 meses por petición, así que los datos se guardan en bloques de medio año por estación: `.cache/stations/<estacion>/<año>-H1.json` (enero-junio) y `-H2.json` (julio-diciembre).
- La primera consulta de una estación descarga desde 1976 los bloques que necesita ese día (unas 50 peticiones, 2-3 minutos), mostrando progreso, tiempo estimado y resultados parciales.
- Después, en segundo plano, se recorre la estación hacia atrás hasta encontrar su primer registro: se para tras 5 años seguidos sin datos, o en 1920. El resultado se guarda en `.cache/stations/<estacion>/meta.json` y, a partir de ahí, cualquier fecha de esa estación responde al instante con el histórico completo.
- Los bloques de más de 30 días de antigüedad son definitivos y no caducan. Los recientes se refrescan cada `RECENT_DATA_TTL_HOURS` horas (por defecto `12`).
- Si un bloque falla, la siguiente consulta descarga únicamente lo que falte.
- Una estación con datos desde 1920 ocupa unos 2,5 MB.

## Notas

- La tendencia se marca como clara cuando la pendiente es al menos el doble de su error estándar; si no, la app lo dice.
- Mapa base: Esri World Light Gray (sin clave). Datos: AEMET OpenData.

## Google Analytics y consentimiento

- La analítica va por Google Tag Manager (contenedor `GTM-5CW9RVXM`). La etiqueta de Google Analytics 4 (`G-N7Q7DCPW4L`) se configura dentro del contenedor, no en el código.
- `public/js/analytics.js` carga GTM solo después de que el visitante pulse «Aceptar» en la barra negra inferior. «Declinar» no carga nada. La decisión se guarda en `localStorage` (`secalienta-consent`) y se puede cambiar con «Preferencias de cookies» en la pantalla de bienvenida; al retirar el consentimiento se borran las cookies `_ga*` y se recarga la página.
- La CSP en `server.js` permite los dominios de Google necesarios sin habilitar scripts inline.
- Tras desplegar, se puede comprobar la recepción de visitas en el informe «En tiempo real» de Google Analytics (los bloqueadores pueden impedir el envío).

## Páginas por estación e histórico de AEMET (SEO)

- `/estacion/<slug>` abre la misma app con la estación ya elegida, más un título, una descripción y dos textos con las cifras reales de esa estación: «¿Hace más calor que antes?» (tendencia, décadas) y «Récords y clima» (récords absolutos, días de calor y helada de antes y ahora, clima mes a mes y récord de cada mes). Hay ficha para las 51 capitales y para cada estación con al menos 10 años completos (`MIN_YEARS_PAGE` en `lib/seo-pages.js`).
- `/temperaturas` lista las capitales. `/historico-aemet` agrupa todas las estaciones por provincia, con los récords más altos y más bajos, las series más largas y cómo descargar datos de AEMET; `/historico-aemet/<provincia>` lista las estaciones de cada provincia (solo si tiene dos o más). Todo entra en `/sitemap.xml`.
- Las capitales y su estación están en `data/capitals.json` (una a mano por capital; Palencia queda fuera hasta cargar el histórico de su estación 2401X). El resto sale de `data/stations.json`: nombre legible, provincia y un slug que no cambia una vez publicado.
- Las cifras están en `data/station-stats.json` (todas las estaciones) y `data/capital-stats.json` (el resumen anual de las capitales, que usa también el bot de Bluesky). Se regeneran (junto con `data/day-records.json`, la efeméride de Bluesky) con `node scripts/build-station-stats.js` (lee Atlas con `MONGODB_URI_READ`; en local, fuera del sandbox; tarda menos de un minuto). Conviene repetirlo cada mes o al cargar estaciones nuevas, y hacer commit del resultado. Los cálculos están en `lib/climate-stats.js`: el año en curso no cuenta para medias ni tendencias, y se descartan valores imposibles, picos aislados y los meses cálidos con mínimas absurdas agrupadas (errores de las series antiguas).
- Landings del histórico (enlazadas desde `/historico-aemet`):
  - `/records-temperatura-espana`: récords oficiales (citados del blog de AEMET), récords de cada provincia y de cada mes, y cuántas series largas han batido su récord de calor o de frío en los últimos 10 años. Todo sale de `data/station-stats.json`.
  - `/que-tiempo-hizo-el-dia-que-naciste`: formulario (fecha + estación) que consulta `GET /api/dia?estacion=<id>&fecha=AAAA-MM-DD` (`public/js/dia.js`). La API lee de Atlas solo la fila de ese día en cada año (proyección), con límite de 30 consultas por minuto e IP y caché de una semana en la CDN para fechas de hace más de dos meses. `?fecha=…&estacion=…` en la URL abre la página con el resultado (para compartir).
  - `/descargar-datos-historicos-aemet`: guía (artículo en `lib/articles.js`) con los pasos de AEMET OpenData y un ejemplo en Python. Si AEMET cambia su API o sus límites, revisarla.
- El servidor rellena la plantilla `public/index.html` (`lib/seo-pages.js`). Si algo no encaja, redirige a `/?estacion=<id>` y la app sigue funcionando. Los nombres de AEMET pasan por `titleCase()` (`lib/names.js` en el servidor y `public/js/format.js` en la app: mismas reglas, para que el título no cambie al cargar).

## Publicación diaria en Bluesky

- Una tarea programada de Vercel (`crons` en `vercel.json`) llama a `GET /api/cron/bluesky` cada hora en que puede tocar algo (en UTC, dos por franja para cubrir el cambio de hora). El código mira la hora de Madrid y los `dailySlots` de `data/editorial.json`:
  - **8:00 y 14:00, la capital más alejada de lo normal** el último día medido, frente a la normal 1991–2020 (`kind: "top"`). La primera del día lleva «fue la capital más cálida/fría respecto a lo normal» y cuántas capitales estuvieron por encima; la de las 14:00 es la siguiente (la misma capital no repite en 48 h) y solo sale si se aleja al menos 1,5 °C (`minAbsDiff`).
  - **Lunes a las 11:00, resumen semanal** con imagen (las 6 capitales más cálidas y las 6 más frías respecto a lo normal) y enlace a `/temperaturas` (`kind: "week"`).
  - **12:00, efeméride** («Tal día como hoy, en 1985, Vitoria-Gasteiz bajó a −17,8 °C…», `kind: "efemeride"`): el récord de máxima o de mínima de ese día del calendario en una capital, con enlace a `/que-tiempo-hizo-el-dia-que-naciste` abierto en esa fecha y esa estación (la tarjeta da el mismo récord). Sale de `data/day-records.json`, que genera `scripts/build-station-stats.js`: por cada día, los récords de las capitales con al menos 30 años de datos ese día, que pasan el control de calidad y que confirma algún día vecino, ordenados por distancia a la media de ese día. Una efeméride al día, la misma capital no repite en 7 días y el 29 de febrero no hay. Hashtag propio (#TalDíaComoHoy).
  - **17:00 en días alternos**, el gráfico «para hoy» de una capital (`kind: "today"`).
- Las normales diarias 1991–2020 de cada capital están precalculadas en `data/day-normals.json` (`node scripts/build-day-normals.js`, solo hace falta repetirlo al añadir estaciones). Así cada pasada lee de Atlas solo el medio año en curso de las 51 estaciones, en una consulta (`lib/anomalies.js`).
- Variables de entorno en Vercel: `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` (contraseña de aplicación) y `CRON_SECRET` (clave que Vercel envía a la ruta; sin ella la ruta responde 401).
- Pruebas: `node scripts/post-bluesky.js --dry-run` muestra el post de esta hora; `--dry-run --top` el de la capital más alejada de lo normal; `--dry-run --week --png=/ruta.png` el resumen semanal y su imagen; `--dry-run --efemeride` la efeméride; con `--force` (y sin `--dry-run`) lo publica ya. En producción, `GET /api/cron/bluesky?dryRun=1&force=1` (o `&kind=top` / `&kind=week` / `&kind=efemeride`) con `Authorization: Bearer <CRON_SECRET>` solo muestra el texto.

### Reposts automáticos

- Una segunda tarea (`/api/cron/bluesky-repost`, 15:00 UTC) reposta como mucho **una publicación al día**, solo de las cuentas verificadas de AEMET y Copernicus (`REPOST_SOURCES` en `lib/bluesky.js`), solo si es reciente (36 h AEMET, 96 h Copernicus) y habla de clima o temperaturas.
- AEMET publica sobre todo avisos meteorológicos: se descartan a propósito (caducan en horas y esta cuenta no es oficial).
- Nunca responde, sigue ni da «me gusta»: discutir de forma automática con terceros es un riesgo de reputación. Para añadir fuentes, añade una entrada a `REPOST_SOURCES` con su filtro de temas, verificando antes que la cuenta es la oficial.
- Prueba sin publicar: `GET /api/cron/bluesky-repost?dryRun=1` con `Authorization: Bearer <CRON_SECRET>`.

### Noticias de clima, red eléctrica y energía

- Una tercera tarea (`/api/cron/bluesky-news`, 2 pasadas al día: 7:30 y 16:30 UTC) publica **una noticia por pasada, hasta 2 al día** (`news.perDay` en `data/editorial.json`; eran 3 hasta el 10-dic-2026, la tercera la sustituye la efeméride), leída de los RSS de `news.sources` (medios en español: EFEverde, Climática, El País, La Vanguardia, El Periódico de la Energía, pv magazine, Energy News, The Conversation). Desde el 18-nov-2026 sin inventos ni ciencia general: diluían la cuenta y no traían interacción.
- El post es un comentario en primera persona en clave de oportunidad + «Vía <medio>» + un hashtag del tema + la tarjeta con el titular y el enlace a la noticia original. Los comentarios son plantillas de `news.comments`, elegidas por el asunto del titular (red, almacenamiento, solar, agua, calor…) y sin repetir las recientes. Sin LLM.
- El tema sigue `news.order` (clima, red, energía) según cuántas van hoy; si no hay noticia de ese tema, pasa al siguiente. Con 2 al día, energía solo sale cuando falta clima o red. Las noticias sobre la red eléctrica española van al tema «red» venga de la fuente que venga. Prefiere fuentes que aún no han salido hoy y nunca repite la misma fuente seguida.
- Antigüedad (`news.ageTiers`): dentro de cada tema prueba primero noticias de 48–96 h, luego 24–120 h y luego 12–120 h, para comentar con algo de perspectiva y no pisar la actualidad. Los RSS guardan pocas noticias antiguas, así que muchas veces sale del segundo escalón.
- Filtros (`lib/news.js`): en medios generalistas el titular tiene que hablar de clima o energía; fuera opinión, titulares-cita, publicidad y ofertas, gadgets, política de partidos, guerras y sucesos con víctimas. No repite enlaces ni la misma historia contada por otro medio.
- Prueba sin publicar: `node scripts/post-bluesky.js --news --dry-run`, o `GET /api/cron/bluesky-news?dryRun=1` con `Authorization: Bearer <CRON_SECRET>`.

### Perfil y starter pack

- `profile` en `data/editorial.json` guarda el nombre, la bio y el starter pack «Clima y tiempo en español». Se aplican a mano con `node scripts/bluesky-profile.js` (necesita `BLUESKY_HANDLE` y `BLUESKY_APP_PASSWORD` en `.env`): `--dry-run` muestra los cambios, `--pin=<enlace de bsky.app>` fija un post y `--starter-pack` crea el pack si no existe y devuelve su enlace. Si el post fijado se ha borrado, lo quita.
