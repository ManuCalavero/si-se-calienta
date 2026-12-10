// Publicación en Bluesky según el playbook de data/editorial.json:
//  - Posts cortos y sin emojis: la capital más alejada de lo normal el último día medido (normal 1991–2020, datos diarios de Atlas),
//    el gráfico «para hoy», un resumen semanal con imagen y una efeméride diaria («tal día como hoy», récords de ese día del
//    calendario en una capital, que enlaza con la herramienta del «día que naciste»). Varias redacciones que se alternan.
//  - Modo evento (p. ej. COP31): hashtag del evento y más reposts de fuentes fiables.
//  - Reposts curados, «me gusta» a lo repostado y seguimiento gradual de una lista cerrada de cuentas oficiales.
//  - Una petición de ayuda ocasional (desactivada hasta confirmar la cuenta de Ko-fi).
// Todo sale de datos propios o de reposts: nada de texto generado ni de opiniones. Sin LLM, sin coste añadido.
const seo = require("./seo-pages");
const capitalsList = require("../data/capitals.json");
const todayChart = require("./today-chart");
const anomalies = require("./anomalies");
const editorial = require("../data/editorial.json");
let dayRecords = {};
try {
  dayRecords = require("../data/day-records.json").days || {};
} catch (_error) {
  // Sin el archivo (scripts/build-station-stats.js) no hay efeméride: el slot se salta.
}

const SERVICE = () => (process.env.BLUESKY_SERVICE || "https://bsky.social").replace(/\/+$/, "");
const SITE = () => (process.env.SITE_URL || "https://secalienta.com").replace(/\/+$/, "");
const MAX_GRAPHEMES = 300;
// Con menos años de datos no se publica la capital: la tendencia no sería fiable.
const MIN_YEARS = 30;

const num = (value, digits = 1) => value.toFixed(digits).replace(".", ",");
const signed = (value, digits = 1) => `${value > 0 ? "+" : value < 0 ? "-" : ""}${num(Math.abs(value), digits)}`;

function graphemes(text) {
  return [...new Intl.Segmenter("es", { granularity: "grapheme" }).segment(text)].length;
}

// Fecha y hora en Madrid, que es lo que importa para «publicar a las 8:00».
function madridParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const pad = (n) => String(n).padStart(2, "0");
  return { year, month, day, hour: get("hour"), dayIndex: Math.floor(Date.UTC(year, month - 1, day) / 86400000), key: `${year}-${pad(month)}-${pad(day)}` };
}

// Evento activo hoy (fecha de Madrid), si lo hay.
function activeEvent(date = new Date()) {
  const { key } = madridParts(date);
  return (editorial.events || []).find((event) => key >= event.from && key <= event.to) || null;
}

function hashtagsFor(date) {
  const event = activeEvent(date);
  return [...(event ? event.hashtags : []), ...(editorial.baseHashtags || [])].slice(0, 3);
}

// Añade los hashtags al final y devuelve el texto con sus facets (posiciones en BYTES UTF-8, como pide Bluesky).
function withFacets(text, { link, url, tags = [] }) {
  let full = text;
  if (tags.length) full += `\n\n${tags.map((tag) => `#${tag}`).join(" ")}`;
  const bytes = (s) => Buffer.byteLength(s, "utf8");
  const facets = [];
  if (link) {
    const index = full.lastIndexOf(link);
    facets.push({
      index: { byteStart: bytes(full.slice(0, index)), byteEnd: bytes(full.slice(0, index)) + bytes(link) },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: url }],
    });
  }
  for (const tag of tags) {
    const needle = `#${tag}`;
    const index = full.lastIndexOf(needle);
    facets.push({
      index: { byteStart: bytes(full.slice(0, index)), byteEnd: bytes(full.slice(0, index)) + bytes(needle) },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag }],
    });
  }
  return { text: full, facets };
}

// Capitales con datos suficientes, en un orden estable (por slug).
function eligibleCapitals() {
  return seo
    .listPublishable()
    .filter((capital) => {
      const stats = seo.getStats(capital.slug);
      return stats && stats.years >= MIN_YEARS && stats.compare && stats.trend;
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

// Textos cortos y directos, sin emojis: una cifra, la ciudad y el enlace. Se alternan varias redacciones
// (y varios cierres) para que la cuenta no suene a bot; la elección cambia con el día y con la hora del slot.
const CTA = [
  (link) => `Compara más datos en ${link}`,
  (link) => `Compara con otros años en ${link}`,
  (link, lugar) => `Más datos de ${lugar} en ${link}`,
  (link) => `Consulta cualquier día del año en ${link}`,
];

// Diferencias de menos de 0,3 °C se cuentan como «en lo normal»: decir «+0,1 °C» sería ruido.
const NEAR_NORMAL = 0.3;

// Post del último día medido frente a la normal 1991–2020. Todas las redacciones llevan la fecha («6 de noviembre»):
// sirve para no repetir el mismo día si AEMET no ha publicado datos nuevos (ver alreadyPosted).
const DAY_BODIES = {
  warm: [
    ({ lugar, d, t, x }) => `${lugar}, +${x} °C sobre lo normal el ${d}: ${t} °C de media.`,
    ({ lugar, d, t, x }) => `${lugar}, ${d}: ${t} °C de media, ${x} °C más de lo normal para esa fecha.`,
    ({ lugar, d, t, x }) => `El ${d}, ${lugar} tuvo ${t} °C de media: ${x} °C por encima de lo normal.`,
    ({ lugar, d, t, x, w }) => `${lugar} registró el ${w} ${d} una media de ${t} °C, ${x} °C más de lo habitual.`,
  ],
  cold: [
    ({ lugar, d, t, x }) => `${lugar}, -${x} °C bajo lo normal el ${d}: ${t} °C de media.`,
    ({ lugar, d, t, x }) => `${lugar}, ${d}: ${t} °C de media, ${x} °C menos de lo normal para esa fecha.`,
    ({ lugar, d, t, x }) => `El ${d}, ${lugar} tuvo ${t} °C de media: ${x} °C por debajo de lo normal.`,
    ({ lugar, d, t, x, w }) => `${lugar} registró el ${w} ${d} una media de ${t} °C, ${x} °C menos de lo habitual.`,
  ],
  normal: [
    ({ lugar, d, t }) => `${lugar}, en lo normal el ${d}: ${t} °C de media.`,
    ({ lugar, d, t }) => `${lugar}, ${d}: ${t} °C de media, en lo normal para esa fecha.`,
    ({ lugar, d, t }) => `El ${d}, ${lugar} tuvo ${t} °C de media, en línea con lo normal.`,
  ],
};

// Post del gráfico «para hoy»: la ventana de ±7 días en torno a hoy, última década frente a la primera de la serie.
const TODAY_BODIES = {
  warm: [
    ({ lugar, d, x, p }) => `${lugar}, en torno al ${d}: ${x} °C más que en ${p}.`,
    ({ lugar, d, x, p }) => `En la última década, los días en torno al ${d} han sido ${x} °C más cálidos en ${lugar} que en ${p}.`,
    ({ lugar, d, x, p }) => `¿Cuánto ha cambiado el ${d} en ${lugar}? +${x} °C desde ${p}.`,
  ],
  cold: [
    ({ lugar, d, x, p }) => `${lugar}, en torno al ${d}: ${x} °C menos que en ${p}.`,
    ({ lugar, d, x, p }) => `¿Cuánto ha cambiado el ${d} en ${lugar}? -${x} °C desde ${p}.`,
  ],
  normal: [
    ({ lugar, d, p }) => `${lugar}, en torno al ${d}: casi igual que en ${p}.`,
    ({ lugar, d, p }) => `¿Cuánto ha cambiado el ${d} en ${lugar}? Apenas nada desde ${p}.`,
  ],
};

// Reserva anual (si el post del día no se puede componer): media anual, primera década frente a la última.
const YEAR_BODIES = {
  warm: [
    ({ lugar, x, p }) => `${lugar}: la temperatura media anual ha subido ${x} °C desde ${p}.`,
    ({ lugar, x, p, a, b }) => `${lugar}, de ${a} °C a ${b} °C de media anual desde ${p}: ${x} °C más.`,
  ],
  cold: [({ lugar, x, p }) => `${lugar}: la temperatura media anual ha bajado ${x} °C desde ${p}.`],
  normal: [({ lugar, p }) => `${lugar}: la temperatura media anual apenas ha cambiado desde ${p}.`],
};

const toneOf = (diff) => (diff >= NEAR_NORMAL ? "warm" : diff <= -NEAR_NORMAL ? "cold" : "normal");
const period = (from, to) => `${from}–${to}`;

// Post de la capital más alejada de lo normal (solo si de verdad es la primera de todas las capitales ese día).
// Lleva el contexto del resto de capitales («31 de 48 por encima de lo normal») y una pregunta que invita a mirar la propia ciudad.
const TOP_BODIES = {
  warm: [
    ({ lugar, d, t, x }) => `${lugar} fue la capital más cálida respecto a lo normal el ${d}: ${t} °C de media, ${x} °C por encima.`,
    ({ lugar, d, t, x }) => `El ${d}, ninguna capital se alejó tanto de lo normal como ${lugar}: ${t} °C de media, +${x} °C.`,
    ({ lugar, d, t, x }) => `La capital más cálida para la fecha, el ${d}, fue ${lugar}: ${t} °C de media, ${x} °C más de lo normal.`,
  ],
  cold: [
    ({ lugar, d, t, x }) => `${lugar} fue la capital más fría respecto a lo normal el ${d}: ${t} °C de media, ${x} °C por debajo.`,
    ({ lugar, d, t, x }) => `El ${d}, ninguna capital se alejó tanto de lo normal como ${lugar}: ${t} °C de media, -${x} °C.`,
  ],
};
const TOP_CONTEXT = ({ warm, cold, total }) =>
  `${anomalies.countLabel(warm >= cold ? warm : cold, total, true)} estuvieron por ${warm >= cold ? "encima" : "debajo"} de lo normal ese día.`;
const TOP_CTA = [
  (link) => `¿Y en tu ciudad? Busca cualquier capital desde ${link}`,
  (link, lugar) => `Más datos de ${lugar}, y de tu ciudad, en ${link}`,
  (link) => `¿Cómo fue en la tuya? Compárala desde ${link}`,
];

// Prueba las redacciones (y cierres) a partir de `step` hasta que una cabe en 300 caracteres.
function buildText({ bodies, data, step, link, url, tags, lugar, ctas = CTA }) {
  for (let i = 0; i < bodies.length * ctas.length; i += 1) {
    const body = bodies[(step + i) % bodies.length](data);
    // El cierre avanza a otro ritmo que la redacción, para que las combinaciones no se repitan en el mismo orden.
    const cta = ctas[(Math.floor((step + i) / bodies.length) + step) % ctas.length](link, lugar);
    const candidate = withFacets(`${body}\n\n${cta}`, { link, url, tags });
    if (graphemes(candidate.text) <= MAX_GRAPHEMES) return candidate;
  }
  return null;
}

function linkFor(capital) {
  const url = `${SITE()}/estacion/${capital.slug}`;
  return { url, shownLink: url.replace(/^https?:\/\//, "") };
}

function cardFor(capital, description) {
  return { uri: linkFor(capital).url, title: `¿Hace más calor que antes en ${capital.lugar}?`, description };
}

// Post anual de la capital `slug` (reserva del post del día). Devuelve null si no se puede.
function composePost(date = new Date(), { slug, salt = 0 } = {}) {
  const eligible = eligibleCapitals();
  if (!eligible.length) return null;
  const when = madridParts(date);
  const capital = slug ? eligible.find((c) => c.slug === slug) : eligible[when.dayIndex % eligible.length];
  if (!capital) return null;

  const s = seo.getStats(capital.slug);
  const { url, shownLink } = linkFor(capital);
  const c = s.compare;
  const diff = Math.round(c.last.value * 10) / 10 - Math.round(c.first.value * 10) / 10;
  const data = { lugar: capital.lugar, x: num(Math.abs(diff)), p: period(c.first.from, c.first.to), a: num(c.first.value), b: num(c.last.value) };
  const built = buildText({ bodies: YEAR_BODIES[toneOf(diff)], data, step: when.dayIndex + salt, link: shownLink, url, tags: hashtagsFor(date), lugar: capital.lugar });
  if (!built) return null;

  const card = cardFor(capital, `Temperatura media anual: ${num(c.last.value)} °C en ${period(c.last.from, c.last.to)}. Datos de AEMET, estación de ${capital.nombre}.`);
  return { slug: capital.slug, capital: capital.lugar, text: built.text, facets: built.facets, card, url, graphemes: graphemes(built.text), kind: "data" };
}

// Post del último día medido frente a la normal 1991–2020. Asíncrono porque consulta Atlas.
// Si falta el dato del día (AEMET se retrasa) devuelve el post anual, y si tampoco se puede, null.
async function composeDay(date = new Date(), { slug, salt = 0 } = {}) {
  const when = madridParts(date);
  const fallback = composePost(date, { slug, salt });
  const capital = eligibleCapitals().find((c) => c.slug === slug);
  if (!capital) return fallback;
  const last = await todayChart.buildLastDay(capital, when);
  if (!last) return fallback;

  const { url, shownLink } = linkFor(capital);
  const data = { lugar: capital.lugar, d: last.dayLabel, w: last.weekday, t: num(last.tmed), x: num(Math.abs(last.diff)) };
  const built = buildText({ bodies: DAY_BODIES[toneOf(last.diff)], data, step: when.dayIndex + salt, link: shownLink, url, tags: hashtagsFor(date), lugar: capital.lugar });
  if (!built) return fallback;

  const card = cardFor(capital, `${last.dayLabel}: ${num(last.tmed)} °C de media frente a una normal de ${num(last.normal)} °C (media de ${todayChart.NORMAL_FROM}–${todayChart.NORMAL_TO} para esos días). Datos de AEMET, estación de ${capital.nombre}.`);
  return {
    slug: capital.slug,
    capital: capital.lugar,
    text: built.text,
    facets: built.facets,
    card,
    url,
    graphemes: graphemes(built.text),
    kind: "day",
    measured: { dayLabel: last.dayLabel, tmed: last.tmed, normal: Math.round(last.normal * 10) / 10, diff: last.diff },
    repeatGuard: last.dayLabel, // no publicar dos veces el mismo día medido de la misma estación
    fallback,
  };
}

// Post «para hoy»: la temperatura media de la ventana de ±7 días en torno a hoy, década a década (datos diarios de Atlas), con el gráfico adjunto.
// Es asíncrono porque consulta Atlas. Devuelve null si faltan datos: mejor no publicar que publicar algo dudoso.
async function composeToday(date = new Date(), { slug, salt = 0 } = {}) {
  const when = madridParts(date);
  const capital = capitalsList.find((c) => c.slug === slug);
  const stats = capital && seo.getStats(capital.slug);
  if (!capital || !stats || stats.years < MIN_YEARS) return null;
  const comparison = await todayChart.buildTodayComparison(capital, { year: when.year, month: when.month, day: when.day });
  if (!comparison) return null;

  const { url, shownLink } = linkFor(capital);
  const s = comparison.summary;
  const data = { lugar: capital.lugar, d: comparison.dayLabel, x: num(Math.abs(s.diff)), p: period(s.first.from, s.first.to) };
  const built = buildText({ bodies: TODAY_BODIES[toneOf(s.diff)], data, step: when.dayIndex + salt, link: shownLink, url, tags: hashtagsFor(date), lugar: capital.lugar });
  if (!built) return null;
  return {
    slug: capital.slug,
    capital: capital.lugar,
    text: built.text,
    facets: built.facets,
    card: null,
    image: { png: comparison.png, alt: comparison.alt },
    url,
    graphemes: graphemes(built.text),
    kind: "today",
  };
}

// Capitales más alejadas de lo normal el último día medido, como posts candidatos ordenados (de mayor a menor |diferencia|).
// publishDaily publica el primero que no haya salido en los dos últimos días. La primera de todas lleva la redacción
// «la capital más cálida/fría»; el resto, la normal del día medido (decir «la más cálida» de la segunda sería falso).
async function composeTop(date = new Date(), { salt = 0, minAbsDiff = 0 } = {}) {
  const when = madridParts(date);
  const eligible = eligibleCapitals();
  const result = await anomalies.dayAnomalies(eligible, when);
  if (!result || !result.items.length) return null;
  const tags = hashtagsFor(date);
  const candidates = [];
  result.items.forEach((item, index) => {
    if (Math.abs(item.diff) < Math.max(minAbsDiff, NEAR_NORMAL)) return;
    const capital = item.capital;
    const { url, shownLink } = linkFor(capital);
    const tone = toneOf(item.diff);
    const data = { lugar: capital.lugar, d: result.dayLabel, w: result.weekday, t: num(item.tmed), x: num(Math.abs(item.diff)) };
    const isFirst = index === 0 && TOP_BODIES[tone];
    const bodies = isFirst ? TOP_BODIES[tone].map((body) => (d) => `${body(d)}\n\n${TOP_CONTEXT(result)}`) : DAY_BODIES[tone];
    const built = buildText({ bodies, data, step: when.dayIndex + salt, link: shownLink, url, tags, lugar: capital.lugar, ctas: TOP_CTA });
    if (!built) return;
    const card = cardFor(capital, `${result.dayLabel}: ${num(item.tmed)} °C de media frente a una normal de ${num(item.normal)} °C (media de ${todayChart.NORMAL_FROM}–${todayChart.NORMAL_TO} para esos días). Datos de AEMET, estación de ${capital.nombre}.`);
    candidates.push({
      slug: capital.slug,
      capital: capital.lugar,
      text: built.text,
      facets: built.facets,
      card,
      url,
      graphemes: graphemes(built.text),
      kind: isFirst ? "top" : "day",
      measured: { dayLabel: result.dayLabel, tmed: item.tmed, normal: Math.round(item.normal * 10) / 10, diff: item.diff, rank: index + 1, of: result.total },
      repeatGuard: result.dayLabel,
    });
  });
  return { candidates, dayLabel: result.dayLabel };
}

// Resumen semanal con imagen: cuántas capitales estuvieron por encima de lo normal en los últimos 7 días medidos y cuál más.
// Enlaza al índice de capitales para que cada uno busque la suya.
async function composeWeek(date = new Date()) {
  const week = await anomalies.weekAnomalies(eligibleCapitals(), madridParts(date));
  if (!week) return null;
  const majorityWarm = week.warm >= week.cold;
  const lead = majorityWarm ? week.items[0] : week.items[week.items.length - 1];
  const head = `La semana ${anomalies.rangeLabel(week)}, ${anomalies.countLabel(majorityWarm ? week.warm : week.cold, week.total)} estuvieron por ${majorityWarm ? "encima" : "debajo"} de lo normal. La que más, ${lead.capital.lugar}: ${signed(lead.diff)} °C.`;
  const url = `${SITE()}/temperaturas`;
  const link = url.replace(/^https?:\/\//, "");
  const built = withFacets(`${head}\n\n¿Y la tuya? Búscala en ${link}`, { link, url, tags: hashtagsFor(date) });
  if (graphemes(built.text) > MAX_GRAPHEMES) return null;
  const image = anomalies.renderWeekPng(week);
  return { slug: "semana", capital: "semana", text: built.text, facets: built.facets, card: null, image, url, graphemes: graphemes(built.text), kind: "week" };
}

// Efeméride: «tal día como hoy», el récord de máxima o de mínima de ese día del calendario en una capital (data/day-records.json,
// ya con control de calidad y confirmado por los días vecinos). Enlaza con la herramienta del «día que naciste» abierta en esa
// fecha y esa estación, que da el mismo récord. Devuelve candidatos de mayor a menor distancia a la media de ese día:
// publishDaily publica el primero cuya capital no haya salido en una efeméride de los últimos días.
const EFEMERIDE_BODIES = {
  hot: [
    ({ lugar, d, y, v, f }) => `Tal día como hoy, en ${y}, ${lugar} llegó a ${v} °C: la máxima más alta de un ${d} desde ${f}, cuando empieza su serie.`,
    ({ lugar, d, y, v, f, m }) => `Un ${d} como hoy, pero de ${y}, ${lugar} marcó ${v} °C de máxima. Ningún otro ${d} desde ${f} ha llegado tan alto allí; lo habitual ronda los ${m} °C.`,
    ({ lugar, d, y, v, n, m }) => `${lugar}, ${d} de ${y}: ${v} °C de máxima, el récord de ese día entre ${n} años con datos. De media, un ${d} allí llega a ${m} °C.`,
  ],
  cold: [
    ({ lugar, d, y, v, f }) => `Tal día como hoy, en ${y}, ${lugar} bajó a ${v} °C: la mínima más baja de un ${d} desde ${f}, cuando empieza su serie.`,
    ({ lugar, d, y, v, f, m }) => `Un ${d} como hoy, pero de ${y}, ${lugar} marcó ${v} °C de mínima. Ningún otro ${d} desde ${f} ha bajado tanto allí; lo habitual ronda los ${m} °C.`,
    ({ lugar, d, y, v, n, m }) => `${lugar}, ${d} de ${y}: ${v} °C de mínima, el récord de frío de ese día entre ${n} años con datos. De media, la mínima de un ${d} allí es de ${m} °C.`,
  ],
};
const EFEMERIDE_CTA = [
  (link) => `¿Qué tiempo hizo el día que naciste? Búscalo en ${link}`,
  (link) => `¿Y el día que naciste? Consúltalo en ${link}`,
  (link) => `Busca cualquier fecha desde 1920 en ${link}`,
];
// Una capital no repite efeméride en esta ventana (se mira en los últimos posts propios).
const EFEMERIDE_GAP_DAYS = 7;

function composeEfemeride(date = new Date()) {
  const when = madridParts(date);
  const pad = (n) => String(n).padStart(2, "0");
  const monthDay = `${pad(when.month)}-${pad(when.day)}`;
  const d = `${when.day} de ${todayChart.MONTHS_FULL[when.month - 1]}`;
  const shown = `${SITE()}${seo.BIRTHDAY_PATH}`.replace(/^https?:\/\//, "");
  // Hashtag propio: un récord de frío de 1945 con #CambioClimático se leería como una opinión.
  const tags = ["TalDíaComoHoy"];
  const candidates = [];
  (dayRecords[monthDay] || []).forEach((record, index) => {
    const capital = capitalsList.find((c) => c.slug === record.slug);
    // Un récord de este mismo año aún no es historia (y el año en curso puede cambiar).
    if (!capital || record.year >= when.year) return;
    const url = `${SITE()}${seo.BIRTHDAY_PATH}?fecha=${record.year}-${monthDay}&estacion=${encodeURIComponent(record.id)}#resultado`;
    const data = { lugar: capital.lugar, d, y: record.year, v: num(record.value), f: record.firstYear, n: record.years, m: num(record.mean) };
    const built = buildText({ bodies: EFEMERIDE_BODIES[record.kind], data, step: when.dayIndex + index, link: shown, url, tags, lugar: capital.lugar, ctas: EFEMERIDE_CTA });
    if (!built) return;
    const what = record.kind === "hot" ? "máxima" : "mínima";
    candidates.push({
      slug: capital.slug,
      stationId: record.id,
      capital: capital.lugar,
      text: built.text,
      facets: built.facets,
      card: {
        uri: url,
        title: "¿Qué tiempo hizo el día que naciste?",
        description: `${d} de ${record.year} en ${capital.nombre}: ${num(record.value)} °C de ${what}, récord de ese día entre ${record.years} años con datos de AEMET. Consulta cualquier fecha y estación.`,
      },
      thumbSlug: null, // la imagen general de la web: la tarjeta habla de la herramienta, no de la capital
      url,
      graphemes: graphemes(built.text),
      kind: "efemeride",
      measured: { fecha: `${record.year}-${monthDay}`, kind: record.kind, value: record.value, mean: record.mean, years: record.years, firstYear: record.firstYear },
    });
  });
  return { candidates, dayLabel: d, efemeride: true };
}

// Enlaces de un post propio (facets y tarjeta): la efeméride muestra siempre la misma ruta, la estación va en el enlace.
function linksOf(value) {
  const uris = [];
  for (const facet of value.facets || []) for (const feature of facet.features || []) if (feature.uri) uris.push(feature.uri);
  if (value.embed && value.embed.external && value.embed.external.uri) uris.push(value.embed.external.uri);
  return uris;
}

// ¿Qué toca publicar a esta hora (Madrid)? Devuelve una publicación o null.
// Un slot con kind "today" rota entre las capitales de su lista `rotate` (se repiten las que se quiere ver más).
async function postForNow(date = new Date()) {
  const when = madridParts(date);
  const slots = editorial.dailySlots || [];
  const weekday = (when.dayIndex + 4) % 7; // 0 = domingo (el 1-1-1970 fue jueves)
  const slot = slots.find((s) => s.hourMadrid === when.hour && (!s.everyNthDay || when.dayIndex % s.everyNthDay === 0) && (s.weekday == null || s.weekday === weekday));
  if (!slot) return null;
  if (slot.kind === "top") {
    const salt = slots.filter((s) => s.kind === "top").indexOf(slot);
    return (await composeTop(date, { salt, minAbsDiff: slot.minAbsDiff || 0 })) || { missing: `post de la capital más alejada de lo normal a las ${when.hour}:00` };
  }
  if (slot.kind === "week") return (await composeWeek(date)) || { missing: `resumen semanal a las ${when.hour}:00` };
  if (slot.kind === "efemeride") return composeEfemeride(date);
  const slug = slot.rotate ? slot.rotate[when.dayIndex % slot.rotate.length] : slot.slug;
  // El orden del slot entre los de su tipo entra en la rotación de redacciones: dos posts del mismo día no salen con la misma frase.
  const salt = slots.filter((s) => (s.kind === "today") === (slot.kind === "today")).indexOf(slot);
  const post = slot.kind === "today" ? await composeToday(date, { slug, salt }) : await composeDay(date, { slug, salt });
  // Toca publicar pero no hay datos suficientes: se avisa (publishDaily lo devuelve como alerta) en vez de fallar en silencio.
  return post || { missing: `${slot.kind === "today" ? "post con gráfico" : "post de datos"} de ${slug} a las ${when.hour}:00` };
}

// Bluesky devuelve a veces un 5xx suelto (p. ej. listRecords: 500 el 10-nov-2026). Las llamadas que se pueden repetir
// sin efectos (lecturas e inicio de sesión) se reintentan con una espera corta; crear un post NO, para no duplicarlo.
const RETRY_DELAYS_MS = [1000, 3000];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function xrpc(method, path, { token, body, headers = {}, query, retry = method === "GET" } = {}) {
  const url = `${SERVICE()}/xrpc/${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
  for (let attempt = 0; ; attempt += 1) {
    const canRetry = retry && attempt < RETRY_DELAYS_MS.length;
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        body,
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (!canRetry) throw error; // red caída o tiempo agotado
      await sleep(RETRY_DELAYS_MS[attempt]);
      continue;
    }
    const payload = await response.json().catch(() => null);
    if (response.ok) return payload;
    if (canRetry && response.status >= 500) {
      await sleep(RETRY_DELAYS_MS[attempt]);
      continue;
    }
    throw new Error(`Bluesky ${path}: ${response.status} ${(payload && (payload.message || payload.error)) || ""}`.trim());
  }
}

async function login() {
  const { BLUESKY_HANDLE: handle, BLUESKY_APP_PASSWORD: password } = process.env;
  if (!handle || !password) throw new Error("Faltan BLUESKY_HANDLE y BLUESKY_APP_PASSWORD");
  return xrpc("POST", "com.atproto.server.createSession", {
    body: JSON.stringify({ identifier: handle, password }),
    headers: { "Content-Type": "application/json" },
    retry: true,
  });
}

async function createRecord(session, collection, record) {
  return xrpc("POST", "com.atproto.repo.createRecord", {
    token: session.accessJwt,
    body: JSON.stringify({ repo: session.did, collection, record }),
    headers: { "Content-Type": "application/json" },
  });
}

// Miniatura de la tarjeta: el gráfico de esa capital (public/img/og/<slug>.jpg); si no existe, la imagen general.
async function uploadThumb(token, slug) {
  try {
    let image = slug ? await fetch(`${SITE()}/img/og/${encodeURIComponent(slug)}.jpg`, { signal: AbortSignal.timeout(10000) }) : null;
    if (!image || !image.ok) image = await fetch(`${SITE()}/img/og.jpg`, { signal: AbortSignal.timeout(10000) });
    if (!image.ok) return null;
    const bytes = Buffer.from(await image.arrayBuffer());
    // Bluesky admite imágenes de hasta ~1 MB en las tarjetas.
    if (bytes.length > 950000) return null;
    const result = await xrpc("POST", "com.atproto.repo.uploadBlob", { token, body: bytes, headers: { "Content-Type": "image/jpeg" } });
    return result.blob;
  } catch (_error) {
    return null; // Sin imagen la tarjeta sale igualmente, solo sin miniatura.
  }
}

async function uploadImage(token, png) {
  if (png.length > 950000) throw new Error("La imagen supera el límite de Bluesky");
  const result = await xrpc("POST", "com.atproto.repo.uploadBlob", { token, body: png, headers: { "Content-Type": "image/png" } });
  return result.blob;
}

// ¿Ya se publicó esto? Evita duplicados si la tarea se ejecuta dos veces o se lanza a mano:
//  - hoy, el mismo tipo de post (con o sin gráfico) de la misma estación;
//  - o, en los posts del día medido, el mismo día de la misma estación en los últimos posts (AEMET aún no ha publicado datos nuevos).
// Devuelve "today", "repeat" o null.
// Últimos posts propios. Si el PDS sigue fallando tras los reintentos, se leen de la API pública (otra infraestructura):
// sin esta lista no se publica, porque se podría duplicar un post.
async function recentOwnPosts(token, did, limit = 40) {
  try {
    const list = await xrpc("GET", "com.atproto.repo.listRecords", {
      token,
      query: { repo: did, collection: "app.bsky.feed.post", limit: String(limit) },
    });
    return (list.records || []).map((record) => record.value || {});
  } catch (error) {
    const url = `${PUBLIC_API}/xrpc/app.bsky.feed.getAuthorFeed?${new URLSearchParams({ actor: did, filter: "posts_no_replies", limit: String(Math.max(limit, 50)) })}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!response || !response.ok) throw error; // las dos fuentes fallan: se avisa con el error original
    const { feed = [] } = await response.json();
    return feed.filter((item) => !item.reason).map((item) => item.post.record || {}); // sin reposts
  }
}

async function alreadyPosted(token, did, post, todayKey) {
  const records = await recentOwnPosts(token, did);
  const link = post.url.replace(/^https?:\/\//, "");
  const dayRegex = post.repeatGuard ? new RegExp(`(^|[^0-9])${post.repeatGuard}([^0-9]|$)`) : null;
  let found = null;
  for (const value of records) {
    const text = String(value.text || "");
    if (!text.includes(link)) continue;
    const withImage = Boolean(value.embed && value.embed.$type === "app.bsky.embed.images");
    const created = value.createdAt ? madridParts(new Date(value.createdAt)).key : "";
    if (created === todayKey && withImage === Boolean(post.image)) return "today";
    if (dayRegex && !withImage && dayRegex.test(text)) found = "repeat";
  }
  return found;
}

// opciones: dryRun (no publica), force (ignora la hora y el duplicado de hoy), slug (capital concreta), today (con slug: post «para hoy» con gráfico),
// kind ("top": capital más alejada de lo normal; "week": resumen semanal; "efemeride": tal día como hoy), date (para pruebas)
async function publishDaily({ dryRun = false, force = false, slug, today = false, kind, date = new Date() } = {}) {
  const when = madridParts(date);
  let post;
  if (kind === "top") post = await composeTop(date);
  else if (kind === "week") post = await composeWeek(date);
  else if (kind === "efemeride") post = composeEfemeride(date);
  else post = slug ? (today ? await composeToday(date, { slug }) : await composeDay(date, { slug })) : await postForNow(date);
  if (post && post.missing) return { posted: false, alert: `No se pudo componer el ${post.missing} (faltan datos).` };
  if (!post) {
    return { posted: false, skipped: slug ? "No hay capital publicable" : `A las ${when.hour}:xx (Madrid) no toca publicar nada` };
  }
  const preview = (p) => ({ kind: p.kind, text: p.text, graphemes: p.graphemes, url: p.url, measured: p.measured, card: p.card ? p.card.description : undefined, withImage: Boolean(p.image), alt: p.image ? p.image.alt : undefined, png: p.image ? p.image.png : undefined });
  if (post.candidates) {
    if (!post.candidates.length) {
      return { posted: false, skipped: post.efemeride ? `No hay efeméride fiable para el ${post.dayLabel}` : `Ninguna capital se aleja lo bastante de lo normal el ${post.dayLabel}` };
    }
    const label = (c) => (post.efemeride ? `${c.capital} ${c.measured.value} (${c.measured.fecha.slice(0, 4)})` : `${c.capital} ${c.measured.diff}`);
    if (dryRun) return { posted: false, dryRun: true, ...preview(post.candidates[0]), next: post.candidates.slice(1, 4).map(label) };
  }
  if (dryRun) return { posted: false, dryRun: true, ...preview(post), fallback: post.fallback ? post.fallback.text : undefined };

  const session = await login();
  if (post.efemeride) {
    // Una efeméride al día, y la misma capital no repite en EFEMERIDE_GAP_DAYS días (se publica la siguiente candidata).
    const recent = await recentOwnPosts(session.accessJwt, session.did, 100);
    const birthday = recent.filter((value) => value.createdAt && linksOf(value).some((uri) => uri.includes(seo.BIRTHDAY_PATH)));
    if (!force && birthday.some((value) => madridParts(new Date(value.createdAt)).key === when.key)) return { posted: false, skipped: "Ya se publicó la efeméride de hoy" };
    const cutoff = Date.now() - EFEMERIDE_GAP_DAYS * 86400000;
    const used = new Set();
    for (const value of birthday) {
      if (new Date(value.createdAt).getTime() < cutoff) continue;
      for (const uri of linksOf(value)) {
        const match = uri.match(/[?&]estacion=([^&#]+)/);
        if (match) used.add(decodeURIComponent(match[1]));
      }
    }
    post = post.candidates.find((candidate) => !used.has(candidate.stationId));
    if (!post) return { posted: false, skipped: "Las capitales con efeméride hoy ya salieron en los últimos días" };
  } else if (post.candidates) {
    // La misma capital no sale dos veces en 48 horas: si la primera ya salió, se publica la siguiente.
    const recent = await recentOwnPosts(session.accessJwt, session.did);
    const cutoff = Date.now() - 48 * 3600 * 1000;
    const recentTexts = recent.filter((value) => value.createdAt && new Date(value.createdAt).getTime() >= cutoff).map((value) => String(value.text || ""));
    post = post.candidates.find((candidate) => !recentTexts.some((text) => text.includes(candidate.url.replace(/^https?:\/\//, ""))));
    if (!post) return { posted: false, skipped: "Las capitales más alejadas de lo normal ya salieron en los dos últimos días" };
  } else if (!force) {
    let seen = await alreadyPosted(session.accessJwt, session.did, post, when.key);
    // El día medido ya se publicó (AEMET no ha actualizado): se publica el post anual en su lugar.
    if (seen === "repeat" && post.fallback) {
      post = post.fallback;
      seen = await alreadyPosted(session.accessJwt, session.did, post, when.key);
    }
    if (seen === "today") return { posted: false, skipped: `Ya se publicó hoy ${post.slug}` };
    if (seen === "repeat") return { posted: false, skipped: `Ya se publicó el último día medido de ${post.slug}` };
  }

  const record = {
    $type: "app.bsky.feed.post",
    text: post.text,
    facets: post.facets,
    langs: ["es"],
    createdAt: new Date().toISOString(),
  };
  let withThumb = false;
  if (post.image) {
    const blob = await uploadImage(session.accessJwt, post.image.png);
    record.embed = { $type: "app.bsky.embed.images", images: [{ alt: post.image.alt, image: blob, aspectRatio: { width: 1200, height: 675 } }] };
  } else if (post.card) {
    const thumb = await uploadThumb(session.accessJwt, post.thumbSlug === undefined ? post.slug : post.thumbSlug);
    withThumb = Boolean(thumb);
    record.embed = { $type: "app.bsky.embed.external", external: { ...post.card, ...(thumb ? { thumb } : {}) } };
  }
  const created = await createRecord(session, "app.bsky.feed.post", record);
  return { posted: true, slug: post.slug, kind: post.kind, uri: created.uri, url: post.url, withThumb, withImage: Boolean(post.image) };
}

// ---------- Reposts curados ----------
// Solo se reposta de cuentas oficiales o medios especializados de una lista cerrada, solo contenido reciente sobre clima.
// No se responde ni se entra en discusiones: discutir con terceros es un riesgo de reputación que no merece la pena.
// AEMET publica sobre todo avisos meteorológicos: se descartan (caducan en horas y esta cuenta no es oficial).
const PUBLIC_API = "https://public.api.bsky.app";
const REPOST_MAX_PER_DAY = 4;
// Un repost por pasada del cron (varias al día, ver vercel.json): se reparten en el día en vez de salir juntos.
const REPOST_MAX_PER_RUN = 1;

// Temas que encajan con la web (calentamiento global y temperaturas). Se compara sobre texto sin tildes y en minúsculas.
const WARMING_TOPICS = /calentamiento|cambio climatico|crisis climatica|global warming|climate change|climate crisis|warmest|hottest|heatwave|heat wave|ola de calor|temperatura|temperature|anomal|record|1\.5|sea ice|hielo marino|nivel del mar|sea level|ocean heat|sequia|drought/;
const NOT_CONTENT = /job|vacanc|tender|webinar|registration|deadline|podcast|newsletter|subscribe|donat|join us|live from|watch live|livestream|side event|follow the/;

const REPOST_SOURCES = [
  {
    handle: "aemet.es",
    maxAgeHours: 36,
    include: /cambio climatico|calentamiento|climatic|serie 19|serie 20|balance climatic|boletin climatic|anomalia|temperaturas superiores|mas calid|mas fri|trimestre|prediccion estacional|ola de calor|record|sequia|adaptecca|escenarios/,
    exclude: /aviso|nota informativa|alerta|borrasca|temporal/,
  },
  {
    handle: "copernicusecmwf.bsky.social",
    maxAgeHours: 96,
    include: /climate bulletin|temperature|warmest|1\.5|sea ice|heat|record|global climate|indicators of global climate|anomal|drought|river flow/,
    exclude: /tender|registration|deadline|course|workshop|attending|general assembly|visualising climate|methane|ozone|haze|fire emission/,
  },
  // Resto de fuentes fiables (instituciones y medios especializados). Entran los temas de calentamiento global y temperaturas;
  // durante un evento activo también lo relacionado con el evento (ver pickRepostCandidates). «eventOnly»: solo mientras hay evento.
  { handle: "wmo-global.bsky.social", maxAgeHours: 72, include: WARMING_TOPICS, exclude: NOT_CONTENT },
  { handle: "ipcc.bsky.social", maxAgeHours: 96, include: WARMING_TOPICS, exclude: NOT_CONTENT },
  { handle: "metoffice.gov.uk", maxAgeHours: 48, include: WARMING_TOPICS, exclude: /warning|forecast|weather today|tonight|overnight|tomorrow|storm|snow|rain|fog|frost|wind|sunny|cold|chilly/ },
  { handle: "berkeleyearth.org", maxAgeHours: 96, include: WARMING_TOPICS, exclude: NOT_CONTENT },
  { handle: "csic.es", maxAgeHours: 96, include: WARMING_TOPICS, exclude: NOT_CONTENT },
  { handle: "csicdivulga.bsky.social", maxAgeHours: 96, include: WARMING_TOPICS, exclude: NOT_CONTENT },
  { handle: "climatica.coop", maxAgeHours: 48, include: WARMING_TOPICS, exclude: /suscr|socio|donaci|newsletter|podcast/ },
  { handle: "carbonbrief.org", maxAgeHours: 48, include: WARMING_TOPICS, exclude: /podcast|newsletter|job|sponsor/ },
];

const normalizeText = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Entre las publicaciones recientes de cada fuente elige las mejores candidatas (dentro de cada una, la que más «me gusta» tiene) y las alterna entre fuentes.
// Las fuentes «eventOnly» exigen además que el texto mencione el evento activo.
function pickRepostCandidates(feedsByHandle, alreadyReposted = new Set(), now = Date.now(), event = null, ageFactor = 1) {
  const eventRegex = event ? new RegExp(event.keywords, "i") : null;
  const perSource = [];
  for (const source of REPOST_SOURCES) {
    if (source.eventOnly && !event) continue;
    const entries = feedsByHandle[source.handle] || [];
    const candidates = entries
      .filter((entry) => !entry.reason && entry.post && entry.post.record && !entry.post.record.reply)
      .filter((entry) => !alreadyReposted.has(entry.post.uri))
      .filter((entry) => now - new Date(entry.post.record.createdAt || entry.post.indexedAt).getTime() <= source.maxAgeHours * ageFactor * 3600 * 1000)
      .filter((entry) => {
        const text = normalizeText(entry.post.record.text);
        if (source.exclude.test(text)) return false;
        if (source.eventOnly) return eventRegex.test(text);
        return source.include.test(text) || Boolean(eventRegex && eventRegex.test(text));
      })
      .sort((a, b) => (b.post.likeCount || 0) - (a.post.likeCount || 0));
    perSource.push(candidates.map((entry) => ({ handle: source.handle, uri: entry.post.uri, cid: entry.post.cid, text: entry.post.record.text, likes: entry.post.likeCount || 0 })));
  }
  // Se alternan las fuentes (la mejor de cada una, luego la segunda…) para que los reposts del día no sean todos de la misma cuenta.
  const picks = [];
  for (let rank = 0; perSource.some((list) => rank < list.length); rank += 1) {
    for (const list of perSource) if (rank < list.length) picks.push(list[rank]);
  }
  return picks;
}

async function readFeed(handle) {
  const url = `${PUBLIC_API}/xrpc/app.bsky.feed.getAuthorFeed?${new URLSearchParams({ actor: handle, filter: "posts_no_replies", limit: "30" })}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`No se pudo leer ${handle}: ${response.status}`);
  return (await response.json()).feed || [];
}

// Sigue, de forma gradual, a las cuentas de la lista cerrada de data/editorial.json. Nunca más de followMaxPerRun por ejecución.
async function followFromList(session, { dryRun = false } = {}) {
  const wanted = editorial.follow || [];
  const max = editorial.followMaxPerRun || 3;
  const existing = await xrpc("GET", "com.atproto.repo.listRecords", {
    token: session.accessJwt,
    query: { repo: session.did, collection: "app.bsky.graph.follow", limit: "100" },
  });
  const followed = new Set((existing.records || []).map((record) => record.value && record.value.subject).filter(Boolean));
  const done = [];
  for (const account of wanted) {
    if (done.length >= max) break;
    let did;
    try {
      did = (await xrpc("GET", "com.atproto.identity.resolveHandle", { query: { handle: account.handle } })).did;
    } catch (_error) {
      continue; // Si el handle ya no existe, se salta sin más.
    }
    if (followed.has(did)) continue;
    if (!dryRun) await createRecord(session, "app.bsky.graph.follow", { $type: "app.bsky.graph.follow", subject: did, createdAt: new Date().toISOString() });
    done.push(account.handle);
  }
  return done;
}

// «Me gusta» a publicaciones de las fuentes fiables que encajan con el tema. Máximo editorial.likesPerRun por pasada.
async function likeCandidates(session, candidates, { dryRun = false } = {}) {
  const max = editorial.likesPerRun || 0;
  if (!max || !candidates.length) return [];
  const own = await xrpc("GET", "com.atproto.repo.listRecords", {
    token: session.accessJwt,
    query: { repo: session.did, collection: "app.bsky.feed.like", limit: "100" },
  });
  const liked = new Set((own.records || []).map((record) => record.value && record.value.subject && record.value.subject.uri).filter(Boolean));
  const done = [];
  for (const pick of candidates) {
    if (done.length >= max) break;
    if (liked.has(pick.uri)) continue;
    if (!dryRun) await createRecord(session, "app.bsky.feed.like", { $type: "app.bsky.feed.like", subject: { uri: pick.uri, cid: pick.cid }, createdAt: new Date().toISOString() });
    done.push({ handle: pick.handle, uri: pick.uri });
  }
  return done;
}

// opciones: dryRun (muestra qué haría, sin publicar y sin necesitar la contraseña), now (para pruebas)
async function repostDaily({ dryRun = false, now = Date.now() } = {}) {
  const date = new Date(now);
  const event = activeEvent(date);
  const cap = event && event.repostMaxPerDay ? event.repostMaxPerDay : REPOST_MAX_PER_DAY;
  const feeds = {};
  for (const source of REPOST_SOURCES) {
    if (source.eventOnly && !event) continue;
    try {
      feeds[source.handle] = await readFeed(source.handle);
    } catch (error) {
      if (!source.eventOnly) throw error; // las fuentes del modo evento son opcionales
    }
  }

  const { BLUESKY_HANDLE: handle, BLUESKY_APP_PASSWORD: password } = process.env;
  let session = null;
  let alreadyReposted = new Set();
  let doneToday = 0;
  if (handle && password) {
    session = await login();
    const own = await xrpc("GET", "com.atproto.repo.listRecords", {
      token: session.accessJwt,
      query: { repo: session.did, collection: "app.bsky.feed.repost", limit: "100" },
    });
    const today = madridParts(date).key;
    alreadyReposted = new Set((own.records || []).map((record) => record.value && record.value.subject && record.value.subject.uri).filter(Boolean));
    doneToday = (own.records || []).filter((record) => record.value && record.value.createdAt && madridParts(new Date(record.value.createdAt)).key === today).length;
  } else if (!dryRun) {
    throw new Error("Faltan BLUESKY_HANDLE y BLUESKY_APP_PASSWORD");
  }

  const candidates = pickRepostCandidates(feeds, alreadyReposted, now, event);
  const picks = candidates.slice(0, Math.min(REPOST_MAX_PER_RUN, Math.max(0, cap - doneToday)));
  const follows = session ? await followFromList(session, { dryRun }) : [];
  // «Me gusta» a otras publicaciones que encajan y no se reposteán (las siguientes en la lista), sin repetir las ya marcadas.
  const likePool = pickRepostCandidates(feeds, alreadyReposted, now, event, 3).filter((c) => !picks.some((p) => p.uri === c.uri)); // los «me gusta» admiten publicaciones algo más antiguas
  const likes = session ? await likeCandidates(session, likePool, { dryRun }) : [];
  if (!picks.length) return { reposted: false, liked: likes, followed: follows, event: event && event.id, skipped: "Hoy no hay nada nuevo que repostear (o ya se alcanzó el máximo del día)" };
  const summary = picks.map((p) => ({ handle: p.handle, uri: p.uri, likes: p.likes, text: p.text.replace(/\s+/g, " ").slice(0, 140) }));
  if (dryRun) return { reposted: false, dryRun: true, event: event && event.id, wouldRepost: summary, dedupe: session ? "activo" : "no comprobado (sin contraseña)" };

  for (const pick of picks) {
    const subject = { uri: pick.uri, cid: pick.cid };
    await createRecord(session, "app.bsky.feed.repost", { $type: "app.bsky.feed.repost", subject, createdAt: new Date().toISOString() });
    await createRecord(session, "app.bsky.feed.like", { $type: "app.bsky.feed.like", subject, createdAt: new Date().toISOString() });
  }
  return { reposted: true, items: summary, liked: likes, followed: follows, event: event && event.id };
}

module.exports = { withFacets, xrpc, login, createRecord, uploadThumb, recentOwnPosts, composeDay, composeToday, composeTop, composeWeek, composeEfemeride, composePost, postForNow, publishDaily, eligibleCapitals, madridParts, activeEvent, repostDaily, pickRepostCandidates, followFromList };
