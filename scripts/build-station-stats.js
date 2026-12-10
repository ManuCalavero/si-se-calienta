// Calcula las cifras de todas las estaciones con histórico completo en Atlas y las guarda en data/:
//   data/stations.json       lista de estaciones (slug, nombre legible, provincia, coordenadas), para /estacion/:slug y /historico-aemet
//   data/station-stats.json  cifras por estación (tendencia, récords, clima mes a mes, días de calor y helada)
//   data/capital-stats.json  el resumen anual de las capitales, con el formato de siempre (lo leen el bot de Bluesky y build-og-images)
//   data/day-records.json    por cada día del calendario, los récords de las capitales más alejados de la media (efeméride de Bluesky)
// Las páginas leen estos archivos, así que no consultan la base por visita.
// Uso: node scripts/build-station-stats.js   (necesita MONGODB_URI_READ en .env; en local, fuera del sandbox)
require("dotenv").config({ quiet: true });
const fs = require("fs/promises");
const path = require("path");
const { MongoClient } = require("mongodb");

const capitals = require("../data/capitals.json");
const { MIN_DAYS_PER_YEAR, stationStats, calendarRecords } = require("../lib/climate-stats");
const { titleCase } = require("../lib/names");

const MONGODB_DB = process.env.MONGODB_DB || "si_se_calienta";
const DATA_DIR = path.join(__dirname, "..", "data");
const CONCURRENCY = 4;
// Candidatos que se guardan por día para la efeméride, de mayor a menor distancia a la media de ese día (en °C: con la
// desviación típica salían casi siempre las Canarias). El bot publica el primero cuya capital no haya salido hace poco.
const DAY_CANDIDATES = 10;

// Nombre legible y slug de cada provincia tal como la escribe el inventario de AEMET.
const PROVINCES = {
  "A CORUÑA": "A Coruña",
  ALBACETE: "Albacete",
  ALICANTE: "Alicante",
  ALMERIA: "Almería",
  "ARABA/ALAVA": "Álava",
  ASTURIAS: "Asturias",
  AVILA: "Ávila",
  BADAJOZ: "Badajoz",
  BALEARES: "Baleares",
  "ILLES BALEARS": "Baleares",
  BARCELONA: "Barcelona",
  BIZKAIA: "Bizkaia",
  BURGOS: "Burgos",
  CACERES: "Cáceres",
  CADIZ: "Cádiz",
  CANTABRIA: "Cantabria",
  CASTELLON: "Castellón",
  CEUTA: "Ceuta",
  "CIUDAD REAL": "Ciudad Real",
  CORDOBA: "Córdoba",
  CUENCA: "Cuenca",
  GIPUZKOA: "Gipuzkoa",
  GIRONA: "Girona",
  GRANADA: "Granada",
  GUADALAJARA: "Guadalajara",
  HUELVA: "Huelva",
  HUESCA: "Huesca",
  JAEN: "Jaén",
  "LA RIOJA": "La Rioja",
  "LAS PALMAS": "Las Palmas",
  LEON: "León",
  LLEIDA: "Lleida",
  LUGO: "Lugo",
  MADRID: "Madrid",
  MALAGA: "Málaga",
  MELILLA: "Melilla",
  MURCIA: "Murcia",
  NAVARRA: "Navarra",
  OURENSE: "Ourense",
  PALENCIA: "Palencia",
  PONTEVEDRA: "Pontevedra",
  SALAMANCA: "Salamanca",
  "SANTA CRUZ DE TENERIFE": "Santa Cruz de Tenerife",
  "STA. CRUZ DE TENERIFE": "Santa Cruz de Tenerife",
  SEGOVIA: "Segovia",
  SEVILLA: "Sevilla",
  SORIA: "Soria",
  TARRAGONA: "Tarragona",
  TERUEL: "Teruel",
  TOLEDO: "Toledo",
  VALENCIA: "Valencia",
  VALLADOLID: "Valladolid",
  "ARABA/ÁLAVA": "Álava",
  ZAMORA: "Zamora",
  ZARAGOZA: "Zaragoza",
};

// Nombres de AEMET sin tildes o con abreviaturas: se escriben a mano (clave = nombre de AEMET ya sin espacios sobrantes).
const NAME_OVERRIDES = {
  "ALCALA DE HENARES": "Alcalá de Henares",
  "ALCAZAR DE SAN JUAN": "Alcázar de San Juan",
  "IBIAS, SAN ANTOLIN": "Ibias, San Antolín",
  "LAS PALMAS DE G.C. (TAFIRA CMT)": "Las Palmas de Gran Canaria, Tafira",
};

function cleanAemetName(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s*\/\s*/g, "/");
}

function prettyName(aemetName) {
  const clean = cleanAemetName(aemetName);
  return NAME_OVERRIDES[clean] || titleCase(clean);
}

function slugify(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Coordenadas del inventario («402439N», «081652W») a grados decimales.
function parseDms(value) {
  const match = String(value || "").trim().toUpperCase().match(/^(\d{2,3})(\d{2})(\d{2})([NSEW])$/);
  if (!match) return null;
  const decimal = Number(match[1]) + Number(match[2]) / 60 + Number(match[3]) / 3600;
  return Math.round((match[4] === "S" || match[4] === "W" ? -decimal : decimal) * 10000) / 10000;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (_error) {
    return fallback;
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await fn(items[index], index);
      }
    })
  );
  return results;
}

function buildStationList(metas, inventory, previous) {
  const capitalById = new Map(capitals.map((c) => [c.id, c]));
  // Un slug ya publicado no cambia aunque AEMET renombre la estación: las URL indexadas siguen valiendo.
  const previousSlug = new Map((previous || []).map((s) => [s.id, s.slug]));
  const used = new Set(capitals.map((c) => c.slug));
  for (const [id, slug] of previousSlug) if (!capitalById.has(id)) used.add(slug);

  const list = metas.map((meta) => {
    const inv = inventory.get(meta._id) || {};
    const capital = capitalById.get(meta._id);
    const provinceName = PROVINCES[cleanAemetName(inv.provincia)] || prettyName(inv.provincia);
    return {
      id: meta._id,
      slug: capital ? capital.slug : previousSlug.get(meta._id) || null,
      nombre: capital ? capital.nombre : prettyName(inv.nombre),
      // Tal cual los da AEMET: la app los pasa por titleCase() y el servidor tiene que pintar lo mismo.
      aemetNombre: String(inv.nombre || "").trim(),
      aemetProvincia: String(inv.provincia || "").trim(),
      provincia: provinceName,
      provinciaSlug: slugify(provinceName),
      altitud: Number.isFinite(Number(inv.altitud)) ? Number(inv.altitud) : null,
      lat: parseDms(inv.latitud),
      lon: parseDms(inv.longitud),
      capital: Boolean(capital),
    };
  });

  // Slugs nuevos: del nombre; si choca con otro, se le añade el indicativo. Las series más largas eligen primero.
  const span = (s) => (metas.find((m) => m._id === s.id).lastYear || 0) - (metas.find((m) => m._id === s.id).firstYear || 0);
  for (const station of [...list].sort((a, b) => span(b) - span(a) || a.id.localeCompare(b.id))) {
    if (station.slug) continue;
    let slug = slugify(station.nombre);
    if (used.has(slug)) slug = `${slug}-${slugify(station.id)}`;
    used.add(slug);
    station.slug = slug;
  }
  // Dos estaciones con el mismo nombre (p. ej. Jaca, antigua y nueva): la que ya no mide lleva sus años detrás.
  const meta = new Map(metas.map((m) => [m._id, m]));
  const byName = new Map();
  for (const station of list) byName.set(station.nombre, [...(byName.get(station.nombre) || []), station]);
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const newest = Math.max(...group.map((s) => meta.get(s.id).lastYear || 0));
    for (const station of group) {
      const { firstYear, lastYear } = meta.get(station.id);
      if (!station.capital && lastYear < newest) station.nombre = `${station.nombre} (${firstYear}–${lastYear})`;
    }
  }
  return list.sort((a, b) => a.slug.localeCompare(b.slug));
}

async function main() {
  if (!process.env.MONGODB_URI_READ) throw new Error("Falta MONGODB_URI_READ en .env");
  const client = new MongoClient(process.env.MONGODB_URI_READ, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(MONGODB_DB);
  const stats = {};
  const dayRecords = {}; // MM-DD → candidatos
  let stations;
  try {
    const metas = await db.collection("station_meta").find({ historyComplete: true }).toArray();
    const inventoryDoc = await db.collection("inventory").findOne({ _id: "stations" });
    const inventory = new Map((inventoryDoc ? inventoryDoc.payload : []).map((s) => [s.idema, s]));
    const previous = await readJson(path.join(DATA_DIR, "stations.json"), []);
    stations = buildStationList(metas, inventory, previous);

    await mapLimit(stations, CONCURRENCY, async (station) => {
      // El prefijo del _id (`<estacion>_`) usa el índice; así no se recorre toda la colección.
      const docs = await db
        .collection("chunks")
        .find({ _id: { $regex: `^${station.id}_` } }, { projection: { year: 1, half: 1, rows: 1 } })
        .toArray();
      const result = stationStats(station.id, docs);
      stats[station.id] = result;
      if (station.capital) {
        for (const [monthDay, entry] of Object.entries(calendarRecords(docs))) {
          for (const [key, kind] of [["tmax", "hot"], ["tmin", "cold"]]) {
            if (!entry[key]) continue;
            (dayRecords[monthDay] = dayRecords[monthDay] || []).push({ slug: station.slug, id: station.id, kind, ...entry[key] });
          }
        }
      }
      const rec = result.records && result.records.tmaxMax ? `${result.records.tmaxMax.value} °C (${result.records.tmaxMax.date})` : "sin récord";
      console.log(`${station.id.padEnd(6)} ${station.slug.padEnd(40)} ${String(docs.length).padStart(3)} bloques · ${String(result.years).padStart(3)} años · máx ${rec}`);
    });
  } finally {
    await client.close();
  }

  const generatedAt = new Date().toISOString();
  await fs.writeFile(path.join(DATA_DIR, "stations.json"), JSON.stringify(stations, null, 1) + "\n");
  await fs.writeFile(path.join(DATA_DIR, "station-stats.json"), JSON.stringify({ generatedAt, minDaysPerYear: MIN_DAYS_PER_YEAR, stats }) + "\n");

  const SUMMARY_KEYS = ["id", "years", "firstYear", "lastYear", "warmest", "coldest", "latest", "trend", "compare", "decades"];
  const capitalStats = {};
  for (const capital of capitals) {
    const full = stats[capital.id];
    capitalStats[capital.slug] = full ? Object.fromEntries(SUMMARY_KEYS.filter((k) => k in full).map((k) => [k, full[k]])) : { id: capital.id, years: 0 };
  }
  await fs.writeFile(path.join(DATA_DIR, "capital-stats.json"), JSON.stringify({ generatedAt, minDaysPerYear: MIN_DAYS_PER_YEAR, stats: capitalStats }, null, 1) + "\n");

  const days = {};
  for (const monthDay of Object.keys(dayRecords).sort()) {
    days[monthDay] = dayRecords[monthDay].sort((a, b) => Math.abs(b.value - b.mean) - Math.abs(a.value - a.mean) || a.slug.localeCompare(b.slug)).slice(0, DAY_CANDIDATES);
  }
  await fs.writeFile(path.join(DATA_DIR, "day-records.json"), JSON.stringify({ generatedAt, days }) + "\n");
  console.log(`\nGuardados data/stations.json (${stations.length}), data/station-stats.json, data/capital-stats.json y data/day-records.json (${Object.keys(days).length} días)`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { prettyName, slugify, parseDms };
