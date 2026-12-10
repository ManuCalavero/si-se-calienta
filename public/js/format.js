const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const formatters = new Map();

export function formatNumber(value, decimals = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (!formatters.has(decimals)) {
    formatters.set(
      decimals,
      new Intl.NumberFormat("es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    );
  }
  return formatters.get(decimals).format(value);
}

export function formatSigned(value, decimals = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const rounded = Number(value.toFixed(decimals));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(rounded), decimals)}`;
}

export function monthName(month) {
  return MONTHS[Number(month) - 1] || String(month);
}

export function prettyDay(month, day) {
  return `${Number(day)} de ${monthName(month)}`;
}

export function formatDuration(seconds) {
  const s = Number(seconds) || 0;
  if (s <= 5) return "unos segundos";
  if (s < 60) return `~${Math.ceil(s / 5) * 5} s`;
  return `~${Math.ceil(s / 60)} min`;
}

// Nombres de AEMET a texto legible: «TALAVERA DE LA REINA» → «Talavera de la Reina».
// Mismas reglas que lib/names.js (el servidor pinta el mismo texto en /estacion/<slug> y la página no se mueve).
const LOWER_WORDS = new Set(["de", "del", "la", "las", "los", "el", "y", "i", "do", "da", "dos", "das", "en"]);
const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

export function titleCase(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/(^|[\s,.\-/(])([\p{L}']+)/gu, (_match, sep, word, offset, whole) => {
      const before = whole.slice(0, offset + sep.length).trimEnd();
      const start = before === "" || /[,(/]$/.test(before);
      if (!start && LOWER_WORDS.has(word)) return sep + word;
      const elided = word.match(/^([dl])'(.+)$/u);
      if (elided) return `${sep}${start ? elided[1].toUpperCase() : elided[1]}'${capitalize(elided[2])}`;
      return sep + capitalize(word);
    });
}

const COOL = [2, 157, 255];
const NEUTRAL = [240, 240, 240];
const WARM = [247, 57, 75];

function mix(a, b, t) {
  return a.map((value, index) => Math.round(value + (b[index] - value) * t));
}

export function anomalyColor(anomaly, scale) {
  if (anomaly === null || anomaly === undefined || !Number.isFinite(anomaly)) return null;
  const t = Math.max(-1, Math.min(1, anomaly / scale));
  const [r, g, b] = t < 0 ? mix(NEUTRAL, COOL, -t) : mix(NEUTRAL, WARM, t);
  return `rgb(${r}, ${g}, ${b})`;
}
