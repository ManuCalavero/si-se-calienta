// Páginas indexables: una por estación (/estacion/:slug), el índice de capitales (/temperaturas),
// el histórico de AEMET (/historico-aemet y /historico-aemet/:provincia) y los artículos.
// La ficha de estación es la misma app: el servidor solo rellena título, descripción, h1 y unos textos con las cifras reales,
// que salen de data/ (generado por scripts/build-station-stats.js). Nada consulta la base por visita.
const fs = require("fs");
const path = require("path");

const capitals = require("../data/capitals.json");
const statsFile = require("../data/capital-stats.json");
const stationsList = require("../data/stations.json");
const stationStatsFile = require("../data/station-stats.json");
const articles = require("./articles");
const { titleCase } = require("./names");
const { CITY_ARTICLES, cityArticleForStation } = require("./city-articles");

// Estaciones que no son capital: con menos años completos que esto la ficha quedaría casi vacía y no se publica.
const MIN_YEARS_PAGE = 10;
// Una estación sin datos en este tiempo se trata como cerrada.
const CLOSED_AFTER_DAYS = 180;

const LINKS = {
  aemetClimate: "https://www.aemet.es/es/serviciosclimaticos/cambio_climat",
  copernicus: "https://climate.copernicus.eu/",
  ipcc: "https://www.ipcc.ch/languages-2/spanish/",
  aemetOpenData: "https://opendata.aemet.es/",
  aemetRecord: "https://aemetblog.es/2022/08/02/14-de-agosto-de-2021se-batio-el-record-de-temperatura-mas-alta-registrada-en-espana/",
};

let appTemplate = null;
try {
  appTemplate = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
} catch (error) {
  console.error("seo-pages: no se pudo leer public/index.html", error.message);
}

// Capitales con imagen propia para compartir (pantallazo de su gráfico, de scripts/build-og-images.mjs).
// La lista va en data/ (con require) y no leyendo public/img/og: así entra seguro en el paquete de la función de Vercel.
let ogImages = new Set();
try {
  ogImages = new Set(require("../data/og-images.json"));
} catch (error) {
  console.error("seo-pages: sin data/og-images.json, se usa la imagen general", error.message);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTHS_LONG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// «del 1 nov al 15 nov»: la ventana de ±7 días en torno a hoy, con el año de referencia 2024 que usa la app.
function windowText(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", month: "numeric", day: "numeric" }).formatToParts(date);
  const month = Number(parts.find((p) => p.type === "month").value);
  const day = Number(parts.find((p) => p.type === "day").value);
  const center = new Date(2024, month - 1, day);
  const from = new Date(center);
  from.setDate(center.getDate() - 7);
  const to = new Date(center);
  to.setDate(center.getDate() + 7);
  const short = (d) => `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return `del ${short(from)} al ${short(to)}`;
}

const num = (value, digits = 1) => value.toFixed(digits).replace(".", ",");
const signed = (value, digits = 1) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${num(Math.abs(value), digits)}`;
// Temperatura con signo menos tipográfico: «−8,4 °C».
const deg = (value) => `${value < 0 ? "−" : ""}${num(Math.abs(value))} °C`;
const yearOf = (iso) => Number(String(iso).slice(0, 4));
// «13 de agosto de 2021»
function longDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return `${d} de ${MONTHS_LONG[m - 1]} de ${y}`;
}
// «13 ago 2021»
function shortDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

// ---------- Estaciones ----------

const bySlug = new Map(capitals.map((capital) => [capital.slug, capital]));
const capitalById = new Map(capitals.map((capital) => [capital.id, capital]));
const generatedAt = Date.parse(stationStatsFile.generatedAt) || Date.now();

// Ficha de cada estación: las capitales llevan sus textos de data/capitals.json (lugar, nota, vecinas…); el resto, lo de data/stations.json.
const stations = stationsList.map((s) => {
  const capital = capitalById.get(s.id);
  const stats = stationStatsFile.stats[s.id] || null;
  const closed = Boolean(stats && stats.lastDate && generatedAt - Date.parse(stats.lastDate) > CLOSED_AFTER_DAYS * 86400000);
  return {
    ...s,
    lugar: capital ? capital.lugar : s.nombre,
    nota: capital ? capital.nota : "",
    vecinas: capital ? capital.vecinas : [],
    aemetNombre: capital ? capital.aemetNombre : s.aemetNombre,
    aemetProvincia: capital ? capital.provincia : s.aemetProvincia,
    stats,
    closed,
  };
});

const published = stations.filter((s) => s.stats && s.stats.years > 0 && (s.capital || s.stats.years >= MIN_YEARS_PAGE));
const stationBySlug = new Map(published.map((s) => [s.slug, s]));

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Estaciones publicadas más cercanas (para enlazar unas fichas con otras).
function nearby(station, { limit = 5, maxKm = 80, filter = () => true } = {}) {
  if (!Number.isFinite(station.lat) || !Number.isFinite(station.lon)) return [];
  return published
    .filter((other) => other.id !== station.id && Number.isFinite(other.lat) && filter(other))
    .map((other) => ({ other, km: distanceKm(station, other) }))
    .filter((item) => item.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((item) => item.other);
}

// Provincias con su lista de estaciones publicadas. Con una sola estación no se hace página: se enlaza la ficha directamente.
const provinces = (() => {
  const map = new Map();
  for (const station of published) {
    if (!map.has(station.provinciaSlug)) map.set(station.provinciaSlug, { slug: station.provinciaSlug, name: station.provincia, stations: [] });
    map.get(station.provinciaSlug).stations.push(station);
  }
  for (const province of map.values()) province.stations.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
})();
const provinceBySlug = new Map(provinces.map((p) => [p.slug, p]));
const hasProvincePage = (province) => province && province.stations.length >= 2;
const provinceHref = (station) => {
  const province = provinceBySlug.get(station.provinciaSlug);
  return hasProvincePage(province) ? `/historico-aemet/${province.slug}` : "/historico-aemet";
};

// API de siempre para el bot de Bluesky: capitales por slug, con el resumen anual de data/capital-stats.json.
function getCapital(slug) {
  return bySlug.get(String(slug || "").toLowerCase()) || null;
}

function getStats(slug) {
  return statsFile.stats[slug] || null;
}

function listPublishable() {
  return capitals.filter((capital) => {
    const stats = getStats(capital.slug);
    return stats && stats.years > 0;
  });
}

function getStation(slug) {
  return stationBySlug.get(String(slug || "").toLowerCase()) || null;
}

const stationById = new Map(published.map((s) => [s.id, s]));
function getStationById(id) {
  return stationById.get(String(id || "").toUpperCase()) || null;
}

// ---------- Texto «¿Hace más calor que antes?» ----------

function trendSentence(stats) {
  if (!stats.trend) {
    return `Con ${stats.years} años completos no hay datos suficientes para calcular una tendencia fiable.`;
  }
  const { perDecade, stderrPerDecade, t } = stats.trend;
  const base = `Ajustando una recta a los ${stats.years} años con datos, la tendencia es de ${signed(perDecade, 2)} °C por década (error estándar de ±${num(stderrPerDecade, 2)} °C).`;
  return Math.abs(t) >= 2
    ? `${base} Es una tendencia estadísticamente significativa.`
    : `${base} Con estos datos no se distingue con claridad de la variabilidad natural entre años.`;
}

// Con capitalName, las capitales se nombran por su ciudad («Sevilla»); si no, por su estación («Huelva, Ronda Este»), para no confundirlas con otras.
const linkList = (list, capitalName = false) =>
  list.map((s) => `<a href="/estacion/${s.slug}">${escapeHtml(capitalName && s.capital ? bySlug.get(s.slug).capital : s.nombre)}</a>`).join(", ");

function buildAbout(station) {
  const stats = station.stats;
  const lugar = escapeHtml(station.lugar);
  const parts = [];

  const altitude = Number.isFinite(station.altitud) ? `, a ${station.altitud.toLocaleString("es-ES")} m de altitud,` : "";
  const intro = [`La estación de ${escapeHtml(station.nombre)} (AEMET ${escapeHtml(station.id)})${altitude} tiene años completos de datos diarios desde ${stats.firstYear}.`];
  if (station.closed && stats.lastDate) intro.push(`Dejó de dar datos en ${MONTHS_LONG[Number(stats.lastDate.slice(5, 7)) - 1]} de ${yearOf(stats.lastDate)}: es una serie histórica cerrada.`);
  if (station.nota) intro.push(escapeHtml(station.nota));
  parts.push(`<p>${intro.join(" ")}</p>`);

  if (stats.compare) {
    const { first, last } = stats.compare;
    const diff = Math.round((last.value - first.value) * 10) / 10;
    parts.push(
      `<p>Entre ${first.from} y ${first.to}, la temperatura media anual fue de ${num(first.value)} °C. Entre ${last.from} y ${last.to}, de ${num(last.value)} °C: una diferencia de ${signed(diff)} °C.</p>`
    );
  }

  parts.push(`<p>${trendSentence(stats)}</p>`);

  parts.push(
    `<p>El año más cálido fue ${stats.warmest.year} (${num(stats.warmest.value)} °C de media) y el más frío ${stats.coldest.year} (${num(stats.coldest.value)} °C). ` +
      `El último año completo, ${stats.latest.year}, tuvo una media de ${num(stats.latest.value)} °C: ${
        stats.latest.rank === 1 ? `el más cálido de los ${stats.years} años con datos` : `el ${stats.latest.rank}.º más cálido de ${stats.years}`
      }.</p>`
  );

  if (stats.decades && stats.decades.length) {
    const rows = stats.decades
      .map((d) => `<tr><th scope="row">${d.decade}s</th><td>${num(d.value)} °C</td><td>${d.years}</td></tr>`)
      .join("");
    parts.push(
      `<table class="about-table"><caption>Temperatura media anual por década en ${lugar}</caption>` +
        `<thead><tr><th scope="col">Década</th><th scope="col">Media</th><th scope="col">Años con dato</th></tr></thead><tbody>${rows}</tbody></table>`
    );
  }

  if (stats.years < 30) {
    parts.push(`<p class="about-warn"><strong>Pocos años de datos.</strong> Esta estación solo tiene ${stats.years} años completos: es poco para hablar de tendencias, interprétalo con cautela.</p>`);
  }

  parts.push(
    `<p>Una sola estación no mide el clima de un país: también refleja su entorno, con cambios de emplazamiento o de instrumentos y el crecimiento de la ciudad. ` +
      `El calentamiento global se estudia con miles de estaciones; para sacar conclusiones consulta ` +
      `<a href="${LINKS.aemetClimate}" target="_blank" rel="noopener noreferrer">AEMET</a>, ` +
      `<a href="${LINKS.copernicus}" target="_blank" rel="noopener noreferrer">Copernicus</a> o el ` +
      `<a href="${LINKS.ipcc}" target="_blank" rel="noopener noreferrer">IPCC</a>.</p>`
  );

  parts.push(
    `<p>Arriba puedes elegir cualquier día del año para ver cómo ha cambiado ese día concreto en ${lugar}, con la media de ±7 días y los datos año a año. ` +
      `Los datos son de <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a> y puedes descargarlos en CSV.</p>`
  );

  const topic = station.capital && cityArticleForStation(station.slug);
  if (topic) parts.push(`<p class="about-links"><a href="/${topic.slug}">${escapeHtml(topic.title)}</a></p>`);

  return `<section class="card station-about" aria-labelledby="about-title"><h2 id="about-title">¿Hace más calor que antes en ${lugar}?</h2>${parts.join("")}</section>`;
}

// ---------- Récords y clima mes a mes ----------

function buildRecords(station) {
  const stats = station.stats;
  const r = stats.records;
  // Sin récords (no debería pasar con 10 años de datos) la ficha conserva al menos sus enlaces.
  if (!r || !r.tmaxMax || !r.tminMin) return `<section class="card station-about">${buildLinks(station)}</section>`;
  const lugar = escapeHtml(station.lugar);
  const range = `${yearOf(stats.firstDate)}–${yearOf(stats.lastDate)}`;
  const parts = [];

  parts.push(
    `<p>La temperatura más alta medida en la estación de ${escapeHtml(station.nombre)} es de <strong>${deg(r.tmaxMax.value)}</strong>, el ${longDate(r.tmaxMax.date)}. ` +
      `La más baja, <strong>${deg(r.tminMin.value)}</strong>, el ${longDate(r.tminMin.date)}.</p>`
  );
  const second = [];
  if (r.tminMax) second.push(`La noche más cálida no bajó de ${deg(r.tminMax.value)} (${longDate(r.tminMax.date)})`);
  if (r.precMax) second.push(`${second.length ? "y el" : "El"} día más lluvioso dejó ${num(r.precMax.value)} mm (${longDate(r.precMax.date)})`);
  if (second.length) parts.push(`<p>${second.join(" ")}.</p>`);

  const ex = stats.extremes;
  if (ex) {
    const rows = [
      ["hot", "Días de 35 °C o más"],
      ["tropical", "Noches tropicales (mín. de 20 °C o más)"],
      ["frost", "Días de helada (mín. de 0 °C o menos)"],
    ]
      .filter(([key]) => Math.max(...ex[key]) >= 1)
      .map(([key, label]) => `<tr><th scope="row">${label}</th><td>${num(ex[key][0])}</td><td>${num(ex[key][1])}</td></tr>`)
      .join("");
    if (rows) {
      parts.push(
        `<table class="about-table"><caption>Días al año, de media: los 10 primeros años completos frente a los 10 últimos</caption>` +
          `<thead><tr><th scope="col"></th><th scope="col">${ex.first.from}–${ex.first.to}</th><th scope="col">${ex.last.from}–${ex.last.to}</th></tr></thead><tbody>${rows}</tbody></table>`
      );
    }
  }

  const climate = stats.climate;
  const monthly = stats.monthly || [];
  const cellRecord = (rec) => (rec ? `${deg(rec.value).replace(" °C", "")}<small>${yearOf(rec.date)}</small>` : "—");
  const rows = MONTHS_SHORT.map((label, i) => {
    const c = climate ? climate.months[i] : null;
    const climateCells = c ? `<td>${num(c.tmax)}</td><td>${num(c.tmin)}</td><td>${c.prec}</td>` : "";
    return `<tr><th scope="row">${label}</th>${climateCells}<td>${cellRecord(monthly[i] && monthly[i].tmaxMax)}</td><td>${cellRecord(monthly[i] && monthly[i].tminMin)}</td></tr>`;
  }).join("");
  const period = climate ? (climate.period.normal ? "normal 1991–2020" : `media ${climate.period.from}–${climate.period.to}`) : "";
  const caption = climate ? `Clima mes a mes (${period}) y récords de cada mes (${range}), en °C y mm` : `Récords de cada mes (${range}), en °C`;
  const head = climate
    ? `<th scope="col">Mes</th><th scope="col">Máx. media</th><th scope="col">Mín. media</th><th scope="col">Lluvia</th><th scope="col">Récord máx.</th><th scope="col">Récord mín.</th>`
    : `<th scope="col">Mes</th><th scope="col">Récord máx.</th><th scope="col">Récord mín.</th>`;
  parts.push(`<div class="about-table-wrap"><table class="about-table about-months"><caption>${caption}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`);

  parts.push(
    `<p class="about-note">Valores diarios de AEMET del ${longDate(stats.firstDate)} al ${longDate(stats.lastDate)}. Son los récords de esta estación en sus años con datos, no los de toda la localidad. ` +
      `Se descartan los valores imposibles y los que parecen errores de medida${station.closed ? "" : "; los últimos días aún pueden cambiar cuando AEMET los valide"}.</p>`
  );

  parts.push(buildLinks(station));

  return `<section class="card station-about" aria-labelledby="records-title"><h2 id="records-title">Récords y clima de ${lugar}</h2>${parts.join("")}</section>`;
}

// Enlaces de la ficha: estaciones cercanas, su provincia y los índices.
function buildLinks(station) {
  const links = [];
  if (station.capital) {
    const neighbours = (station.vecinas || []).map((slug) => stationBySlug.get(slug)).filter(Boolean);
    if (neighbours.length) links.push(`Capitales cercanas: ${linkList(neighbours, true)}.`);
    const others = nearby(station, { limit: 4, maxKm: 70, filter: (s) => !s.capital });
    if (others.length) links.push(`Otras estaciones cerca: ${linkList(others)}.`);
  } else {
    const close = nearby(station, { limit: 5 });
    if (close.length) links.push(`Estaciones cercanas: ${linkList(close)}.`);
  }
  links.push(
    `<a href="${provinceHref(station)}">Histórico de AEMET en ${escapeHtml(station.provincia)}</a> · <a href="/historico-aemet">Todas las estaciones</a>` +
      `${station.capital ? ' · <a href="/temperaturas">Todas las capitales</a>' : ""} · <a href="/cambio-climatico-hay-esperanza">¿Hay esperanza con el cambio climático?</a>`
  );
  return `<p class="about-links">${links.join(" ")}</p>`;
}

// ---------- Título y descripción de la ficha ----------

function stationTitle(station) {
  const { firstYear } = station.stats;
  if (station.capital) {
    // Google recorta los títulos por encima de ~60 caracteres: en los nombres largos se omite el «Datos desde».
    const full = `¿Hace más calor que antes en ${station.lugar}? Datos desde ${firstYear}`;
    return full.length > 62 ? `¿Hace más calor que antes en ${station.lugar}?` : full;
  }
  const options = [
    `${station.nombre}: temperaturas históricas y récords desde ${firstYear}`,
    `${station.nombre}: temperaturas históricas y récords`,
    `${station.nombre}: temperaturas históricas`,
  ];
  return options.find((title) => title.length <= 62) || options[options.length - 1];
}

function describe(station) {
  const stats = station.stats;
  if (station.capital) {
    if (stats.trend) {
      return `Evolución de la temperatura en ${station.lugar} desde ${stats.firstYear}: ${signed(stats.trend.perDecade, 1)} °C por década. Compara cualquier día con ese mismo día del pasado. Datos de AEMET.`;
    }
    return `Temperaturas en ${station.lugar} desde ${stats.firstYear}. Compara cualquier día del año con ese mismo día del pasado. Datos de AEMET.`;
  }
  const record = stats.records && stats.records.tmaxMax ? ` Récord: ${deg(stats.records.tmaxMax.value)} (${shortDate(stats.records.tmaxMax.date)}).` : "";
  const trend = stats.trend ? ` Tendencia: ${signed(stats.trend.perDecade, 1)} °C por década.` : "";
  // «Huelva (Huelva)» sobra: la provincia solo se añade si el nombre no la lleva ya.
  const where = station.nombre.startsWith(station.provincia) ? station.nombre : `${station.nombre} (${station.provincia})`;
  return `Histórico de temperaturas en ${where} desde ${stats.firstYear}, con datos de AEMET.${record}${trend} Clima mes a mes.`;
}

// ---------- Página de estación ----------

function replaceOnce(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`plantilla sin coincidencia: ${pattern}`);
  return html.replace(pattern, () => replacement);
}

// Devuelve el HTML de la app con los datos de la estación, o null si algo no encaja (el servidor redirige entonces a la app).
function renderStationPage(slug, siteUrl) {
  const station = getStation(slug);
  if (!appTemplate || !station) return null;
  const stats = station.stats;

  const url = `${siteUrl}/estacion/${station.slug}`;
  const title = stationTitle(station);
  const description = describe(station);
  const ogTitle = `${title} · secalienta.com`;
  const crumbs = station.capital
    ? [
        { name: "Temperaturas por capital", item: `${siteUrl}/temperaturas` },
        { name: station.lugar, item: url },
      ]
    : [
        { name: "Histórico AEMET", item: `${siteUrl}/historico-aemet` },
        ...(hasProvincePage(provinceBySlug.get(station.provinciaSlug)) ? [{ name: station.provincia, item: `${siteUrl}/historico-aemet/${station.provinciaSlug}` }] : []),
        { name: station.nombre, item: url },
      ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#pagina`,
        url,
        name: title,
        description,
        inLanguage: "es",
        isPartOf: { "@type": "WebSite", name: "secalienta.com", url: `${siteUrl}/` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [{ name: "secalienta.com", item: `${siteUrl}/` }, ...crumbs].map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
      },
    ],
  };

  try {
    let html = appTemplate;
    html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
    html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeHtml(description)}" />`);
    html = replaceOnce(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`);
    html = replaceOnce(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${escapeHtml(description)}" />`);
    html = replaceOnce(html, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${escapeHtml(ogTitle)}" />`);
    html = replaceOnce(html, /<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${escapeHtml(description)}" />`);
    if (station.capital && ogImages.has(station.slug)) {
      const image = `${siteUrl}/img/og/${station.slug}.jpg`;
      const alt = `Gráfico de secalienta.com para ${titleCase(station.aemetNombre)}: temperaturas máximas, mínimas y lluvia, año a año desde ${stats.firstYear}, con su tendencia.`;
      html = replaceOnce(html, /<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${image}" />`);
      html = replaceOnce(html, /<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${image}" />`);
      html = replaceOnce(html, /<meta property="og:image:alt" content="[^"]*" \/>/, `<meta property="og:image:alt" content="${escapeHtml(alt)}" />`);
    }
    html = replaceOnce(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`);
    html = replaceOnce(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
    html = replaceOnce(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`);
    // La página sale ya en el estado «estación elegida»: así el panel no salta de tamaño al cargar.
    html = replaceOnce(html, /<body class="welcome-open">/, `<body class="has-selection" data-station="${escapeHtml(station.id)}">`);
    html = replaceOnce(html, /<section id="panel" class="panel" aria-labelledby="panel-title" hidden>/, '<section id="panel" class="panel" aria-labelledby="panel-title">');
    html = replaceOnce(html, /<h2 id="panel-title"><\/h2>/, `<h1 id="panel-title">${escapeHtml(titleCase(station.aemetNombre))}</h1>`);
    // Se rellenan ya en el servidor (los vuelve a escribir la app) para que la cabecera no cambie de alto ni de líneas al cargar.
    html = replaceOnce(html, /<span id="panel-eyebrow"><\/span>/, `<span id="panel-eyebrow">${escapeHtml(`Estación ${station.id} · ${titleCase(station.aemetProvincia)}`)}</span>`);
    html = replaceOnce(html, /<p id="panel-sub" class="panel-sub"><\/p>/, `<p id="panel-sub" class="panel-sub" data-ssr="1">${escapeHtml(`Media ${windowText()} · ${stats.firstYear}–${stats.lastYear}`)}</p>`);
    // La hoja ya sale abierta: sin esta clase la app la «abre» con una animación al arrancar.
    html = replaceOnce(html, /<section id="panel" class="panel" aria-labelledby="panel-title">/, '<section id="panel" class="panel open" aria-labelledby="panel-title">');
    html = replaceOnce(html, /<div id="panel-body" class="panel-body">/, '<div id="panel-body" class="panel-body is-loading">');
    html = replaceOnce(html, /<!--station-about-->/, buildAbout(station) + buildRecords(station));
    return html;
  } catch (error) {
    console.error(`seo-pages: ${station.slug}: ${error.message}`);
    return null;
  }
}

// ---------- Índice /temperaturas ----------

function renderIndexPage(siteUrl) {
  const url = `${siteUrl}/temperaturas`;
  const title = "Temperaturas históricas en las capitales de provincia";
  const description = "¿Hace más calor que antes en tu ciudad? Tendencia de la temperatura por década en las capitales de provincia, con datos de AEMET desde hace décadas.";
  const rows = listPublishable()
    .sort((a, b) => a.capital.localeCompare(b.capital, "es"))
    .map((capital) => {
      const stats = getStats(capital.slug);
      const trend = stats.trend ? `${signed(stats.trend.perDecade, 2)} °C` : "—";
      const note = stats.years < 30 ? ' <span class="short" title="Pocos años de datos">·&nbsp;datos cortos</span>' : "";
      return `<tr><th scope="row"><a href="/estacion/${capital.slug}">${escapeHtml(capital.capital)}</a></th><td class="col-station">${escapeHtml(capital.nombre)}</td><td>${stats.firstYear}</td><td class="num">${trend}${note}</td></tr>`;
    })
    .join("");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es", isPartOf: { "@type": "WebSite", name: "secalienta.com", url: `${siteUrl}/` } },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "secalienta.com", item: `${siteUrl}/` },
          { "@type": "ListItem", position: 2, name: "Temperaturas por capital", item: url },
        ],
      },
    ],
  };

  return renderContentPage({ siteUrl, url, title: `${title} · secalienta.com`, description, jsonLd, main: `
      <h1>Temperaturas históricas en las capitales de provincia</h1>
      <p class="lead">¿Hace más calor que antes en tu ciudad? Elige una capital para ver cómo ha cambiado su temperatura y comparar cualquier día del año con ese mismo día en el pasado. Los datos son de las estaciones de la Agencia Estatal de Meteorología (<a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a>).</p>
      <div class="table-wrap">
        <table class="capitals">
          <caption>Tendencia de la temperatura media anual por capital</caption>
          <thead><tr><th scope="col">Capital</th><th scope="col" class="col-station">Estación</th><th scope="col">Años completos desde</th><th scope="col" class="num">Tendencia por década</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="note">La tendencia es la pendiente de una recta ajustada a la temperatura media anual de cada estación. Cada estación mide su entorno: muchas están en aeropuertos, algunas han cambiado de emplazamiento y los años de datos varían mucho, así que no son comparables entre sí sin cautela. Una sola estación no mide el calentamiento global; para eso consulta <a href="${LINKS.aemetClimate}" target="_blank" rel="noopener noreferrer">AEMET</a>, <a href="${LINKS.copernicus}" target="_blank" rel="noopener noreferrer">Copernicus</a> o el <a href="${LINKS.ipcc}" target="_blank" rel="noopener noreferrer">IPCC</a>.</p>
      <p class="note">¿Tu ciudad no es capital? En el <a href="/historico-aemet">histórico de AEMET</a> hay ${published.length} estaciones por provincia, con sus récords y su clima mes a mes.</p>
      <h2 class="section-title">Tópicos del clima, con datos</h2>
      <ul class="topic-list">${CITY_ARTICLES.map((a) => `<li><a href="/${a.slug}">${escapeHtml(a.title)}</a></li>`).join("")}</ul>
      <p class="note">¿Te preocupa el futuro? Lee <a href="/cambio-climatico-hay-esperanza">qué ha mejorado y qué no en la lucha contra el cambio climático</a>.</p>
` });
}

// ---------- Histórico de AEMET: /historico-aemet y /historico-aemet/:provincia ----------

const stationLink = (s) => `<a href="/estacion/${s.slug}">${escapeHtml(s.nombre)}</a>`;
const closedMark = (s) => (s.closed ? ' <span class="short">·&nbsp;cerrada</span>' : "");

function topRecords(list, key, higher, limit) {
  return list
    .filter((s) => s.stats.records && s.stats.records[key])
    .sort((a, b) => (higher ? b.stats.records[key].value - a.stats.records[key].value : a.stats.records[key].value - b.stats.records[key].value))
    .slice(0, limit);
}

function recordsTable(list, key, caption) {
  const rows = list
    .map((s) => {
      const rec = s.stats.records[key];
      return `<tr><th scope="row">${stationLink(s)}</th><td class="col-station">${escapeHtml(s.provincia)}</td><td>${shortDate(rec.date)}</td><td class="num">${deg(rec.value)}</td></tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="capitals"><caption>${caption}</caption><thead><tr><th scope="col">Estación</th><th scope="col" class="col-station">Provincia</th><th scope="col">Fecha</th><th scope="col" class="num">Temperatura</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function hubJsonLd(siteUrl, url, title, description, crumbs) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#pagina`, url, name: title, description, inLanguage: "es", isPartOf: { "@type": "WebSite", name: "secalienta.com", url: `${siteUrl}/` } },
      {
        "@type": "BreadcrumbList",
        itemListElement: [{ name: "secalienta.com", item: `${siteUrl}/` }, ...crumbs].map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
      },
    ],
  };
}

function renderHistoricoPage(siteUrl) {
  const url = `${siteUrl}/historico-aemet`;
  const count = published.length;
  const oldest = Math.min(...published.map((s) => s.stats.firstYear));
  const title = `Histórico AEMET: temperaturas y récords de ${count} estaciones`;
  const description = `Datos diarios de ${count} estaciones de AEMET desde ${oldest}: récords de temperatura, clima mes a mes y cómo ha cambiado cada sitio. Por provincia, gratis y con fuentes.`;

  const hottest = topRecords(published, "tmaxMax", true, 10);
  const coldest = topRecords(published, "tminMin", false, 10);
  const longest = [...published].sort((a, b) => a.stats.firstYear - b.stats.firstYear || b.stats.years - a.stats.years).slice(0, 10);
  const longestRows = longest
    .map((s) => `<tr><th scope="row">${stationLink(s)}${closedMark(s)}</th><td class="col-station">${escapeHtml(s.provincia)}</td><td>${s.stats.firstYear}</td><td class="num">${s.stats.years}</td></tr>`)
    .join("");
  const provinceItems = provinces
    .map((p) => {
      const href = hasProvincePage(p) ? `/historico-aemet/${p.slug}` : `/estacion/${p.stations[0].slug}`;
      return `<li><a href="${href}">${escapeHtml(p.name)}</a> <span>${p.stations.length === 1 ? "1 estación" : `${p.stations.length} estaciones`}</span></li>`;
    })
    .join("");
  const top = hottest[0];
  const bottom = coldest[0];

  const main = `
      <h1>Histórico de AEMET: temperaturas y récords de ${count} estaciones</h1>
      <p class="lead">Aquí tienes los datos diarios de ${count} estaciones de la Agencia Estatal de Meteorología (AEMET), algunas desde ${oldest}, ordenados por provincia. Cada estación tiene sus récords, su clima mes a mes y cómo ha cambiado su temperatura. Se actualizan cada día.</p>
      <p class="note">secalienta.com es un proyecto independiente: no es una web de AEMET. Usamos sus datos abiertos de <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a> y los cálculos son nuestros.</p>
      <ul class="hub-links">
        <li><a href="${BIRTHDAY_PATH}">¿Qué tiempo hizo el día que naciste?</a> <span>Cualquier día desde 1920</span></li>
        <li><a href="${RECORDS_PATH}">Récords de temperatura en España</a> <span>Por provincia y por mes</span></li>
        <li><a href="${GUIDE_PATH}">Cómo descargar datos de AEMET</a> <span>Paso a paso, con ejemplo</span></li>
      </ul>

      <h2 class="section-title">Por provincia</h2>
      <ul class="province-grid">${provinceItems}</ul>

      <h2 class="section-title">Las temperaturas más altas</h2>
      <p>De estas ${count} estaciones, la temperatura más alta la midió ${stationLink(top)}: ${deg(top.stats.records.tmaxMax.value)} el ${longDate(top.stats.records.tmaxMax.date)}. El récord oficial de España, según AEMET, es de 47,6 °C en La Rambla (Córdoba), ese mismo 14 de agosto de 2021 (<a href="${LINKS.aemetRecord}" target="_blank" rel="noopener noreferrer">blog de AEMET</a>), en una estación que no está en esta lista.</p>
      ${recordsTable(hottest, "tmaxMax", "Las 10 estaciones con la máxima más alta de su serie")}

      <h2 class="section-title">Las temperaturas más bajas</h2>
      <p>La más baja de todas es la de ${stationLink(bottom)}: ${deg(bottom.stats.records.tminMin.value)} el ${longDate(bottom.stats.records.tminMin.date)}.</p>
      ${recordsTable(coldest, "tminMin", "Las 10 estaciones con la mínima más baja de su serie")}
      <p class="note">Los récords de cada provincia y de cada mes, y si se baten más récords de calor que de frío: <a href="${RECORDS_PATH}">récords de temperatura en España</a>.</p>

      <h2 class="section-title">Las series más largas</h2>
      <p>Las estaciones con más años de datos son las que mejor muestran cómo ha cambiado el clima. Las más antiguas empiezan en ${oldest}; algunas ya no miden, pero su serie sigue aquí.</p>
      <div class="table-wrap"><table class="capitals"><caption>Estaciones con datos desde hace más tiempo</caption><thead><tr><th scope="col">Estación</th><th scope="col" class="col-station">Provincia</th><th scope="col">Desde</th><th scope="col" class="num">Años completos</th></tr></thead><tbody>${longestRows}</tbody></table></div>

      <h2 class="section-title">Cómo descargar el histórico de AEMET</h2>
      <ol class="steps">
        <li><strong>En secalienta.com:</strong> en la ficha de cada estación, la pestaña «Tabla» descarga en CSV un día concreto del año, año a año (por ejemplo, todos los 15 de agosto desde que hay datos). Sin registro.</li>
        <li><strong>En AEMET OpenData:</strong> pide una clave gratuita con tu correo en <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">opendata.aemet.es</a> y consulta los valores climatológicos diarios de la estación que quieras. Cada petición admite como mucho seis meses, así que una serie larga son muchas peticiones.</li>
        <li><strong>Busca el indicativo:</strong> cada estación tiene un código (por ejemplo, 3195 es Madrid, Retiro). Lo tienes en la cabecera de cada ficha.</li>
      </ol>
      <p>Más detalle, con un ejemplo en Python para bajar una serie entera, en la <a href="${GUIDE_PATH}">guía para descargar datos históricos de AEMET</a>.</p>

      <h2 class="section-title">Preguntas frecuentes</h2>
      <dl class="faq">
        <dt>¿Son datos oficiales?</dt>
        <dd>Los valores diarios son los que publica AEMET. Los récords, medias y tendencias los calculamos nosotros con esos datos. Descartamos valores imposibles y picos aislados que parecen errores, y los últimos días pueden cambiar cuando AEMET los valide.</dd>
        <dt>¿Por qué no está mi pueblo?</dt>
        <dd>AEMET tiene unas 900 estaciones con datos diarios abiertos. Aquí están las ${count} con al menos 10 años completos que hemos cargado, y vamos sumando más. Mientras, busca la más cercana en tu provincia.</dd>
        <dt>¿Qué es la normal 1991–2020?</dt>
        <dd>La media de esos 30 años, el periodo de referencia que usa la Organización Meteorológica Mundial. Si una estación no tiene datos suficientes en ese periodo, su ficha usa todos sus años y lo indica.</dd>
        <dt>¿Los récords de una estación son los de su ciudad?</dt>
        <dd>No siempre. Son los de esa estación en los años que lleva midiendo. Muchas están en aeropuertos o a las afueras, y una misma ciudad puede tener varias estaciones con récords distintos.</dd>
      </dl>
      <p class="note">¿Prefieres empezar por las capitales? <a href="/temperaturas">Temperaturas históricas en las capitales de provincia</a>.</p>
`;
  const jsonLd = hubJsonLd(siteUrl, url, title, description, [{ name: "Histórico AEMET", item: url }]);
  return renderContentPage({ siteUrl, url, title, description, jsonLd, main });
}

function renderProvincePage(slug, siteUrl) {
  const province = provinceBySlug.get(String(slug || "").toLowerCase());
  if (!hasProvincePage(province)) return null;
  const url = `${siteUrl}/historico-aemet/${province.slug}`;
  const list = province.stations;
  const n = list.length;
  const fullTitle = `Histórico AEMET en ${province.name}: temperaturas y récords`;
  const title = fullTitle.length > 62 ? `Histórico AEMET en ${province.name}` : fullTitle;
  const longest = [...list].sort((a, b) => a.stats.firstYear - b.stats.firstYear)[0];
  const [hot] = topRecords(list, "tmaxMax", true, 1);
  const [cold] = topRecords(list, "tminMin", false, 1);
  const description = `${n} estaciones de AEMET en ${province.name} con datos diarios desde ${longest.stats.firstYear}. Récord: ${deg(hot.stats.records.tmaxMax.value)} en ${hot.nombre} (${yearOf(hot.stats.records.tmaxMax.date)}). Clima mes a mes y tendencia.`;

  const rows = list
    .map((s) => {
      const st = s.stats;
      const rec = (key) => (st.records && st.records[key] ? `${deg(st.records[key].value)} <small>${yearOf(st.records[key].date)}</small>` : "—");
      const trend = st.trend ? `${signed(st.trend.perDecade, 2)} °C` : "—";
      const label = s.capital ? `${stationLink(s)} <span class="short">·&nbsp;capital</span>` : stationLink(s);
      return `<tr><th scope="row">${label}${closedMark(s)}</th><td>${st.firstYear}</td><td class="num">${rec("tmaxMax")}</td><td class="num">${rec("tminMin")}</td><td class="num col-station">${trend}</td></tr>`;
    })
    .join("");
  const others = provinces
    .filter((p) => p.slug !== province.slug)
    .map((p) => `<a href="${hasProvincePage(p) ? `/historico-aemet/${p.slug}` : `/estacion/${p.stations[0].slug}`}">${escapeHtml(p.name)}</a>`)
    .join(", ");

  const main = `
      <h1>Histórico de AEMET en ${escapeHtml(province.name)}</h1>
      <p class="lead">${n} estaciones de AEMET en ${escapeHtml(province.name)} con datos diarios. La serie más larga es la de ${stationLink(longest)}, desde ${longest.stats.firstYear}. La temperatura más alta medida entre todas ellas es de ${deg(hot.stats.records.tmaxMax.value)}, en ${stationLink(hot)} el ${longDate(hot.stats.records.tmaxMax.date)}. La más baja, ${deg(cold.stats.records.tminMin.value)}, en ${stationLink(cold)} el ${longDate(cold.stats.records.tminMin.date)}.</p>
      <div class="table-wrap">
        <table class="capitals months stations-table">
          <caption>Estaciones de AEMET en ${escapeHtml(province.name)}: récords de su serie y tendencia de la temperatura media anual</caption>
          <thead><tr><th scope="col">Estación</th><th scope="col">Desde</th><th scope="col" class="num">Récord máx.</th><th scope="col" class="num">Récord mín.</th><th scope="col" class="num col-station">Tendencia por década</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="note">Cada récord es el de esa estación en los años que lleva midiendo. La tendencia necesita al menos 15 años completos y no compara bien estaciones con periodos distintos. Datos de <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a>; secalienta.com no es una web de AEMET.</p>
      <h2 class="section-title">Otras provincias</h2>
      <p class="note">${others}. <a href="/historico-aemet">Ver el histórico de AEMET completo</a>.</p>
`;
  const jsonLd = hubJsonLd(siteUrl, url, title, description, [
    { name: "Histórico AEMET", item: `${siteUrl}/historico-aemet` },
    { name: province.name, item: url },
  ]);
  return renderContentPage({ siteUrl, url, title, description, jsonLd, main });
}

// ---------- Récords de temperatura en España (/records-temperatura-espana) ----------

const RECORDS_PATH = "/records-temperatura-espana";
const BIRTHDAY_PATH = "/que-tiempo-hizo-el-dia-que-naciste";
const GUIDE_PATH = "/descargar-datos-historicos-aemet";
const STATS_YEAR = new Date(generatedAt).getUTCFullYear();
const OFFICIAL = {
  hot: { text: "47,6 °C en La Rambla (Córdoba), el 14 de agosto de 2021", href: LINKS.aemetRecord },
  cold: { text: "−30 °C en el observatorio Calamocha-VOR (Teruel), el 17 de diciembre de 1963", href: "https://aemetblog.es/2021/01/12/los-records-de-frio-tras-la-borrasca-filomena-y-el-calentamiento-global/" },
};

// ¿Caen más récords de calor que de frío? En las series largas y activas, cuántos récords absolutos y mensuales son de los
// últimos 10 años, frente a los que tocarían por azar si cada año tuviera la misma probabilidad (10 de N años).
function recentRecords() {
  const from = STATS_YEAR - 10;
  const long = published.filter((s) => !s.closed && s.stats.records && s.stats.monthly && s.stats.years >= 50);
  const recent = (rec) => Boolean(rec) && yearOf(rec.date) >= from;
  const share = (s) => Math.min(1, (yearOf(s.stats.lastDate) - from + 1) / (yearOf(s.stats.lastDate) - yearOf(s.stats.firstDate) + 1));
  const expected = long.reduce((acc, s) => acc + share(s), 0);
  return {
    from,
    n: long.length,
    hot: long.filter((s) => recent(s.stats.records.tmaxMax)).length,
    cold: long.filter((s) => recent(s.stats.records.tminMin)).length,
    expected: Math.round(expected),
    monthlyHot: long.reduce((acc, s) => acc + s.stats.monthly.filter((m) => recent(m.tmaxMax)).length, 0),
    monthlyCold: long.reduce((acc, s) => acc + s.stats.monthly.filter((m) => recent(m.tminMin)).length, 0),
    monthlyExpected: Math.round(expected * 12),
  };
}

const provinceLink = (p) => `<a href="${hasProvincePage(p) ? `/historico-aemet/${p.slug}` : `/estacion/${p.stations[0].slug}`}">${escapeHtml(p.name)}</a>`;
const recordCell = (s, rec, when) => `${deg(rec.value)}<small>${escapeHtml(s.nombre)} · ${when(rec.date)}</small>`;

function renderRecordsPage(siteUrl) {
  const url = `${siteUrl}${RECORDS_PATH}`;
  const title = "Récords de temperatura en España, por provincia y por mes";
  const r = recentRecords();
  const [hottest] = topRecords(published, "tmaxMax", true, 1);
  const [coldest] = topRecords(published, "tminMin", false, 1);
  const description = `El récord de calor en España es de 47,6 °C (La Rambla, 2021). Récords de temperatura máxima y mínima de cada provincia y de cada mes, con datos de ${published.length} estaciones de AEMET.`;

  const provinceRows = provinces
    .map((p) => {
      const [hot] = topRecords(p.stations, "tmaxMax", true, 1);
      const [cold] = topRecords(p.stations, "tminMin", false, 1);
      if (!hot || !cold) return "";
      return `<tr><th scope="row">${provinceLink(p)}</th><td class="num">${recordCell(hot, hot.stats.records.tmaxMax, shortDate)}</td><td class="num">${recordCell(cold, cold.stats.records.tminMin, shortDate)}</td></tr>`;
    })
    .join("");

  const monthRows = MONTHS_LONG.map((label, i) => {
    const withMonth = published.filter((s) => s.stats.monthly && s.stats.monthly[i]);
    const hot = withMonth.filter((s) => s.stats.monthly[i].tmaxMax).sort((a, b) => b.stats.monthly[i].tmaxMax.value - a.stats.monthly[i].tmaxMax.value)[0];
    const cold = withMonth.filter((s) => s.stats.monthly[i].tminMin).sort((a, b) => a.stats.monthly[i].tminMin.value - b.stats.monthly[i].tminMin.value)[0];
    const cell = (s, rec) => (s ? `${deg(rec.value)}<small><a href="/estacion/${s.slug}">${escapeHtml(s.nombre)}</a> · ${shortDate(rec.date)}</small>` : "—");
    return `<tr><th scope="row">${label}</th><td class="num">${cell(hot, hot && hot.stats.monthly[i].tmaxMax)}</td><td class="num">${cell(cold, cold && cold.stats.monthly[i].tminMin)}</td></tr>`;
  }).join("");

  const main = `
      <h1>Récords de temperatura en España</h1>
      <p class="lead">El récord oficial de calor en España es de ${OFFICIAL.hot.text}. El de frío en los observatorios de AEMET, ${OFFICIAL.cold.text}. Aquí tienes además los récords de cada provincia y de cada mes, calculados con los datos diarios de ${published.length} estaciones de AEMET.</p>

      <ul class="key-facts" aria-label="Datos clave">
        <li><strong>47,6&nbsp;°C</strong><span>récord oficial de calor: La Rambla (Córdoba), 2021</span></li>
        <li><strong>−30&nbsp;°C</strong><span>récord de frío en observatorios de AEMET: Calamocha (Teruel), 1963</span></li>
        <li><strong>${r.hot}&nbsp;de&nbsp;${r.n}</strong><span>series de 50 años o más con su máxima absoluta desde ${r.from}</span></li>
        <li><strong>${r.cold}&nbsp;de&nbsp;${r.n}</strong><span>con su mínima absoluta desde ${r.from}</span></li>
      </ul>

      <h2 class="section-title">¿Se baten más récords de calor que de frío?</h2>
      <p>Sí, y por mucho. De las ${r.n} estaciones que siguen midiendo y tienen al menos 50 años completos de datos, ${r.hot} marcaron su temperatura más alta de toda la serie en ${r.from} o después. Si el clima no hubiera cambiado y cada año tuviera la misma probabilidad de batir el récord, cabría esperar unas ${r.expected}. Con el frío pasa lo contrario: solo ${r.cold} estaciones tienen su mínima más baja en esos años.</p>
      <p>Mes a mes se ve lo mismo: de los ${r.n * 12} récords mensuales de máxima de esas estaciones, ${r.monthlyHot} son de ${r.from} o después (por azar tocarían unos ${r.monthlyExpected}); de los de mínima, solo ${r.monthlyCold}. Cada estación refleja también su entorno, como el crecimiento de la ciudad o un cambio de emplazamiento, pero la diferencia entre calor y frío es demasiado grande para explicarla solo así.</p>

      <h2 class="section-title">Las más altas y las más bajas de estas estaciones</h2>
      <p>De las ${published.length} estaciones, la temperatura más alta la midió <a href="/estacion/${hottest.slug}">${escapeHtml(hottest.nombre)}</a>: ${deg(hottest.stats.records.tmaxMax.value)} el ${longDate(hottest.stats.records.tmaxMax.date)}. La más baja, <a href="/estacion/${coldest.slug}">${escapeHtml(coldest.nombre)}</a>: ${deg(coldest.stats.records.tminMin.value)} el ${longDate(coldest.stats.records.tminMin.date)}. Las diez más altas y las diez más bajas están en el <a href="/historico-aemet">histórico de AEMET</a>.</p>

      <h2 class="section-title">Récords de cada provincia</h2>
      <div class="table-wrap">
        <table class="capitals months records-table">
          <caption>Temperatura más alta y más baja medida en las estaciones de cada provincia</caption>
          <thead><tr><th scope="col">Provincia</th><th scope="col" class="num">Máxima</th><th scope="col" class="num">Mínima</th></tr></thead>
          <tbody>${provinceRows}</tbody>
        </table>
      </div>

      <h2 class="section-title">Récords de cada mes</h2>
      <div class="table-wrap">
        <table class="capitals months records-table">
          <caption>Temperatura más alta y más baja de cada mes entre las ${published.length} estaciones</caption>
          <thead><tr><th scope="col">Mes</th><th scope="col" class="num">Máxima</th><th scope="col" class="num">Mínima</th></tr></thead>
          <tbody>${monthRows}</tbody>
        </table>
      </div>

      <p class="note">Los récords de provincia y de mes son los de las estaciones con al menos 10 años de datos que tenemos cargadas, no los de todas las estaciones de AEMET: puede haber valores más extremos en otras. Descartamos valores imposibles y los que parecen errores de medida, y los últimos días pueden cambiar cuando AEMET los valide. secalienta.com no es una web de AEMET.</p>
      <p class="note">¿Y el día que naciste? <a href="${BIRTHDAY_PATH}">Mira qué tiempo hizo</a> en cualquier estación desde 1920.</p>

      <section class="sources" aria-labelledby="fuentes">
        <h2 id="fuentes">Fuentes</h2>
        <ol>
          <li>AEMET. <a href="${OFFICIAL.hot.href}" target="_blank" rel="noopener noreferrer">14 de agosto de 2021: se batió el récord de temperatura más alta registrada en España</a> (blog de AEMET, agosto de 2022).</li>
          <li>AEMET. <a href="${OFFICIAL.cold.href}" target="_blank" rel="noopener noreferrer">Los récords de frío tras la borrasca Filomena y el calentamiento global</a> (blog de AEMET, enero de 2021).</li>
          <li>Valores climatológicos diarios de <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a>; cálculos de secalienta.com.</li>
        </ol>
      </section>
`;
  const jsonLd = hubJsonLd(siteUrl, url, title, description, [
    { name: "Histórico AEMET", item: `${siteUrl}/historico-aemet` },
    { name: "Récords de temperatura", item: url },
  ]);
  return renderContentPage({ siteUrl, url, title, description, jsonLd, main });
}

// ---------- ¿Qué tiempo hizo el día que naciste? (/que-tiempo-hizo-el-dia-que-naciste) ----------

// Ejemplos para probar: el enlace abre la herramienta con la fecha y la estación ya puestas.
const BIRTHDAY_EXAMPLES = [
  { fecha: "2021-08-14", id: "5361X", label: "14 de agosto de 2021 en Montoro, 47,4 °C, el máximo de estas estaciones" },
  { fecha: "2021-01-09", id: "3195", label: "9 de enero de 2021 en Madrid, Retiro, la nevada de Filomena" },
  { fecha: "2010-07-11", id: "3195", label: "11 de julio de 2010 en Madrid, Retiro, la final del Mundial" },
  { fecha: "1969-07-20", id: "0200E", label: "20 de julio de 1969 en Barcelona, Fabra, la llegada a la Luna" },
  { fecha: "1952-01-28", id: "3013", label: "28 de enero de 1952 en Molina de Aragón, su noche más fría" },
];

function renderBirthdayPage(siteUrl) {
  const url = `${siteUrl}${BIRTHDAY_PATH}`;
  const title = "¿Qué tiempo hizo el día que naciste? Datos de AEMET desde 1920";
  const description = `Temperatura máxima, mínima y lluvia de cualquier día desde 1920 en ${published.length} estaciones de AEMET, comparada con ese mismo día en todos los años. Gratis y sin registro.`;
  const today = new Date(generatedAt).toISOString().slice(0, 10);
  const options = provinces
    .map(
      (p) =>
        `<optgroup label="${escapeHtml(p.name)}">${p.stations
          .map(
            (s) =>
              `<option value="${escapeHtml(s.id)}" data-desde="${s.stats.firstDate}" data-hasta="${s.stats.lastDate}" data-lat="${s.lat}" data-lon="${s.lon}" data-slug="${s.slug}"${s.id === "3195" ? " selected" : ""}>${escapeHtml(s.nombre)} (desde ${yearOf(s.stats.firstDate)})</option>`
          )
          .join("")}</optgroup>`
    )
    .join("");
  const examples = BIRTHDAY_EXAMPLES.filter((e) => published.some((s) => s.id === e.id))
    .map((e) => `<li><a href="${BIRTHDAY_PATH}?fecha=${e.fecha}&amp;estacion=${encodeURIComponent(e.id)}#resultado">${escapeHtml(e.label)}</a></li>`)
    .join("");

  const main = `
      <h1>¿Qué tiempo hizo el día que naciste?</h1>
      <p class="lead">Elige una fecha desde 1920 y la estación de AEMET más cercana: verás la temperatura máxima, la mínima y la lluvia de ese día, y cómo fue comparado con ese mismo día en todos los años con datos.</p>

      <form id="dia-form" class="day-form" action="${BIRTHDAY_PATH}" method="get">
        <label>Fecha<input id="dia-fecha" name="fecha" type="date" min="1920-01-01" max="${today}" required /></label>
        <label>Estación<select id="dia-estacion" name="estacion">${options}</select></label>
        <button type="submit" class="button">Ver qué tiempo hizo</button>
      </form>
      <p id="dia-aviso" class="day-hint" hidden></p>
      <section id="resultado" class="day-result" aria-live="polite" hidden></section>

      <h2 class="section-title">Algunos días para probar</h2>
      <ul class="topic-list">${examples}</ul>

      <h2 class="section-title">Cómo funciona</h2>
      <dl class="faq">
        <dt>¿De dónde salen los datos?</dt>
        <dd>De los valores climatológicos diarios que publica AEMET en <a href="${LINKS.aemetOpenData}" target="_blank" rel="noopener noreferrer">AEMET OpenData</a>: la máxima y la mínima de cada día en cada estación, y la lluvia acumulada. Son los de la estación que elijas, no los de tu calle: muchas están en aeropuertos o a las afueras.</dd>
        <dt>¿Y si mi estación no tiene datos de ese año?</dt>
        <dd>Cada estación empezó a medir en un año distinto: lo tienes entre paréntesis en la lista. Si no hay datos de tu fecha, te propondremos la estación más cercana que sí los tenga.</dd>
        <dt>¿Qué significa el puesto?</dt>
        <dd>Comparamos la máxima de ese día con la del mismo día del calendario en todos los años con datos de la estación. «El 5.º más caluroso de 80» quiere decir que solo en cuatro años ese día fue más caluroso.</dd>
        <dt>¿Puedo ver más?</dt>
        <dd>Sí: desde el resultado puedes abrir la ficha de la estación, con cómo ha cambiado ese día del año, sus récords y su clima mes a mes. También están los <a href="${RECORDS_PATH}">récords de temperatura en España</a> y el <a href="/historico-aemet">histórico de AEMET por provincia</a>.</dd>
      </dl>
      <p class="note">secalienta.com es un proyecto independiente, no una web de AEMET. Los últimos días pueden tardar en aparecer o cambiar cuando AEMET los valide.</p>
`;
  const jsonLd = hubJsonLd(siteUrl, url, title, description, [
    { name: "Histórico AEMET", item: `${siteUrl}/historico-aemet` },
    { name: "¿Qué tiempo hizo el día que naciste?", item: url },
  ]);
  return renderContentPage({ siteUrl, url, title, description, jsonLd, main, scripts: ["/js/dia.js"] });
}

// Plantilla común de las páginas de texto (/temperaturas, histórico y artículos): cabecera de la marca y pages.css.
function renderContentPage({ siteUrl, url, title, description, jsonLd, main, ogType = "website", mainClass = "page", image = "/img/og.jpg", imageAlt = "", scripts = [] }) {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <script src="/js/analytics.js" defer></script>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#c7c7c7" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${url}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:locale" content="es_ES" />
    <meta property="og:url" content="${url}" />
    <meta property="og:site_name" content="secalienta.com" />
    <meta property="og:image" content="${siteUrl}${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
${imageAlt ? `    <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />
` : ""}    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
    <link rel="icon" href="/favicon.ico" sizes="32x32" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon-48.png" type="image/png" sizes="48x48" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400..600&family=Inter+Tight:wght@500..700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/pages.css" />
${scripts.map((src) => `    <script src="${src}" defer></script>\n`).join("")}  </head>
  <body>
    <a class="skip-link" href="#contenido">Saltar al contenido</a>
    <header class="site-header">
      <a class="brand" href="/" aria-label="secalienta.com, ir al mapa"><span class="brand-mark" aria-hidden="true"></span><strong>secalienta.com</strong></a>
      <a class="open-map" href="/">Abrir el mapa</a>
    </header>
    <main id="contenido" class="${mainClass}">${main}    </main>
  </body>
</html>
`;
}

// ---------- Artículos (/cambio-climatico-hay-esperanza…) ----------

const DATE_FMT = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function renderArticlePage(slug, siteUrl) {
  const article = articles.getArticle(slug);
  if (!article) return null;
  const url = `${siteUrl}/${article.slug}`;
  const image = article.image || "/img/og.jpg";
  const crumbs = [{ name: "secalienta.com", item: `${siteUrl}/` }];
  if (article.parent) crumbs.push({ name: article.parent.name, item: `${siteUrl}${article.parent.path}` });
  crumbs.push({ name: article.title, item: url });
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#articulo`,
        mainEntityOfPage: url,
        headline: article.title,
        description: article.description,
        inLanguage: "es",
        datePublished: article.published,
        dateModified: article.modified,
        image: `${siteUrl}${image}`,
        ...(article.place ? { contentLocation: { "@type": "Place", name: `${article.place}, España` } } : {}),
        author: { "@type": "Organization", name: "secalienta.com", url: `${siteUrl}/` },
        publisher: { "@type": "Organization", name: "secalienta.com", url: `${siteUrl}/`, logo: { "@type": "ImageObject", url: `${siteUrl}/apple-touch-icon.png` } },
        isPartOf: { "@type": "WebSite", name: "secalienta.com", url: `${siteUrl}/` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
      },
    ],
  };
  const date = DATE_FMT.format(new Date(`${article.modified}T00:00:00Z`));
  const main = `
      <article class="article">
        <h1>${escapeHtml(article.title)}</h1>
        <p class="byline">secalienta.com · <time datetime="${article.modified}">Actualizado el ${date}</time></p>
${article.body}
      </article>
`;
  return renderContentPage({ siteUrl, url, title: article.seoTitle || article.title, description: article.description, jsonLd, main, ogType: "article", mainClass: "page page-article", image, imageAlt: article.imageAlt });
}

function renderNotFoundPage() {
  return `<!doctype html><html lang="es"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="robots" content="noindex" /><title>Página no encontrada · secalienta.com</title><link rel="stylesheet" href="/pages.css" /></head><body><main class="page"><h1>No encontramos esa página</h1><p class="lead">Prueba con el <a href="/historico-aemet">histórico de AEMET por provincia</a>, el <a href="/temperaturas">listado de capitales</a> o abre <a href="/">el mapa</a>.</p></main></body></html>`;
}

function sitemapUrls(siteUrl) {
  // lastmod: Google lo usa para decidir qué volver a rastrear (ignora priority). Fichas e índices cambian al regenerar las estadísticas.
  const statsDate = (stationStatsFile.generatedAt || statsFile.generatedAt || "").slice(0, 10) || undefined;
  const urls = [
    { loc: `${siteUrl}/`, priority: "1.0" },
    { loc: `${siteUrl}/temperaturas`, priority: "0.8", lastmod: statsDate },
    { loc: `${siteUrl}/historico-aemet`, priority: "0.8", lastmod: statsDate },
    { loc: `${siteUrl}${RECORDS_PATH}`, priority: "0.7", lastmod: statsDate },
    { loc: `${siteUrl}${BIRTHDAY_PATH}`, priority: "0.7", lastmod: statsDate },
  ];
  for (const article of articles.ARTICLES) urls.push({ loc: `${siteUrl}/${article.slug}`, priority: "0.6", lastmod: article.modified });
  for (const province of provinces.filter(hasProvincePage)) urls.push({ loc: `${siteUrl}/historico-aemet/${province.slug}`, priority: "0.6", lastmod: statsDate });
  for (const station of published) urls.push({ loc: `${siteUrl}/estacion/${station.slug}`, priority: station.capital ? "0.7" : "0.5", lastmod: statsDate });
  return urls;
}

module.exports = {
  getCapital,
  getStats,
  listPublishable,
  getStation,
  renderStationPage,
  renderIndexPage,
  renderHistoricoPage,
  renderProvincePage,
  renderRecordsPage,
  renderBirthdayPage,
  getStationById,
  RECORDS_PATH,
  BIRTHDAY_PATH,
  renderArticlePage,
  renderNotFoundPage,
  sitemapUrls,
  articleSlugs: articles.ARTICLES.map((a) => a.slug),
};
