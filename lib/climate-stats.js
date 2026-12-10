// Cálculos sobre los datos diarios de una estación. Entrada: los bloques de Atlas ({ year, rows: { "MM-DD": { tmax, tmin, tmed, prec } } }).
// Los usa scripts/build-station-stats.js; las páginas leen el resultado ya guardado en data/, nunca la base por visita.

// Un año cuenta solo si tiene al menos estos días con dato: evita medias y recuentos sesgados por huecos.
const MIN_DAYS_PER_YEAR = 330;
// Con menos años no se calcula tendencia ni comparación de periodos.
const MIN_YEARS_TREND = 15;
const MIN_YEARS_COMPARE = 20;
const COMPARE_YEARS = 10;
const MIN_YEARS_PER_DECADE = 5;
// Un mes cuenta para el clima mes a mes con al menos estos días de temperatura.
const MIN_DAYS_PER_MONTH = 25;
// Normal climatológica de la OMM; si la estación no llega a estos años en 1991–2020, se usa todo su periodo.
const NORMAL = [1991, 2020];
const MIN_NORMAL_YEARS = 20;
const MIN_FALLBACK_YEARS = 5;
// El año y el mes en curso (hora de Madrid) aún no están cerrados: no cuentan en medias ni recuentos, sí en los récords.
function nowInMadrid() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "numeric" }).formatToParts(new Date());
  return { year: Number(parts.find((p) => p.type === "year").value), month: Number(parts.find((p) => p.type === "month").value) };
}
const NOW = nowInMadrid();
// Límites plausibles en España (récord oficial: 47,6 °C en La Rambla, 2021): fuera de ellos el dato es un error.
const LIMITS = { tmax: [-25, 48.5], tmin: [-32, 33], prec: [0, 850] };
// Una temperatura que se separa más que esto del día anterior y del siguiente se toma por error de transcripción.
const SPIKE = 12;

const isNum = Number.isFinite;
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values) => values.reduce((acc, value) => acc + value, 0) / values.length;

function regression(points) {
  const meanX = mean(points.map((p) => p.x));
  const meanY = mean(points.map((p) => p.y));
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - meanX) ** 2;
    sxy += (p.x - meanX) * (p.y - meanY);
  }
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const sse = points.reduce((acc, p) => acc + (p.y - (intercept + slope * p.x)) ** 2, 0);
  const stderr = Math.sqrt(sse / (points.length - 2)) / Math.sqrt(sxx);
  return { slope, stderr, t: stderr > 0 ? slope / stderr : 0 };
}

// ---------- Media anual (la misma cuenta que usaban las fichas de capitales) ----------

function annualMeans(docs) {
  const perYear = new Map();
  for (const doc of docs) {
    for (const row of Object.values(doc.rows || {})) {
      if (row && isNum(row.tmed)) {
        const entry = perYear.get(doc.year) || { sum: 0, days: 0 };
        entry.sum += row.tmed;
        entry.days += 1;
        perYear.set(doc.year, entry);
      }
    }
  }
  return [...perYear.entries()]
    .filter(([year, entry]) => year < NOW.year && entry.days >= MIN_DAYS_PER_YEAR)
    .map(([year, entry]) => ({ year, value: entry.sum / entry.days }))
    .sort((a, b) => a.year - b.year);
}

function summarize(id, years) {
  const summary = { id, years: years.length };
  if (!years.length) return summary;

  summary.firstYear = years[0].year;
  summary.lastYear = years[years.length - 1].year;
  const warmest = years.reduce((a, b) => (b.value > a.value ? b : a));
  const coldest = years.reduce((a, b) => (b.value < a.value ? b : a));
  summary.warmest = { year: warmest.year, value: round(warmest.value) };
  summary.coldest = { year: coldest.year, value: round(coldest.value) };

  const latest = years[years.length - 1];
  const rank = [...years].sort((a, b) => b.value - a.value).findIndex((y) => y.year === latest.year) + 1;
  summary.latest = { year: latest.year, value: round(latest.value), rank };

  if (years.length >= MIN_YEARS_TREND) {
    const fit = regression(years.map((y) => ({ x: y.year, y: y.value })));
    summary.trend = { perDecade: round(fit.slope * 10, 2), stderrPerDecade: round(fit.stderr * 10, 2), t: round(fit.t, 1) };
  }

  if (years.length >= MIN_YEARS_COMPARE) {
    const first = years.slice(0, COMPARE_YEARS);
    const last = years.slice(-COMPARE_YEARS);
    summary.compare = {
      first: { from: first[0].year, to: first[first.length - 1].year, value: round(mean(first.map((y) => y.value))) },
      last: { from: last[0].year, to: last[last.length - 1].year, value: round(mean(last.map((y) => y.value))) },
    };
  }

  const byDecade = new Map();
  for (const y of years) {
    const decade = Math.floor(y.year / 10) * 10;
    if (!byDecade.has(decade)) byDecade.set(decade, []);
    byDecade.get(decade).push(y.value);
  }
  summary.decades = [...byDecade.entries()]
    .filter(([, values]) => values.length >= MIN_YEARS_PER_DECADE)
    .map(([decade, values]) => ({ decade, value: round(mean(values)), years: values.length }))
    .sort((a, b) => a.decade - b.decade);

  return summary;
}

// ---------- Días con control de calidad ----------

// Lista ordenada de días [{ date: "AAAA-MM-DD", year, month, tmax, tmin, prec }] con los valores dudosos ya a null.
function cleanDays(docs) {
  const days = [];
  for (const doc of docs) {
    for (const [monthDay, row] of Object.entries(doc.rows || {})) {
      if (!row) continue;
      days.push({ date: `${doc.year}-${monthDay}`, year: doc.year, month: Number(monthDay.slice(0, 2)), tmax: row.tmax, tmin: row.tmin, prec: row.prec });
    }
  }
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (const day of days) {
    for (const key of ["tmax", "tmin", "prec"]) {
      const [lo, hi] = LIMITS[key];
      if (!isNum(day[key]) || day[key] < lo || day[key] > hi) day[key] = null;
    }
    if (day.tmax !== null && day.tmin !== null && day.tmax < day.tmin) {
      day.tmax = null;
      day.tmin = null;
    }
  }

  // Picos aislados: se comparan con el valor original de los vecinos (días consecutivos de verdad).
  const flagged = [];
  for (let i = 0; i < days.length; i += 1) {
    for (const key of ["tmax", "tmin"]) {
      const value = days[i][key];
      if (value === null) continue;
      const prev = consecutive(days, i, -1);
      const next = consecutive(days, i, 1);
      const far = (neighbour) => neighbour && neighbour[key] !== null && Math.abs(value - neighbour[key]) > SPIKE;
      if (far(prev) && far(next)) flagged.push([i, key]);
    }
  }
  for (const [i, key] of flagged) days[i][key] = null;

  dropColdSummerMonths(days);
  return days;
}

// Meses cálidos (mayo–octubre) con varias mínimas absurdamente bajas: en las series antiguas es un fallo de instrumento o de
// transcripción que dura semanas (Huelva, julio de 1938, con mínimas de 8 °C), no un episodio real. Se descartan las mínimas de ese mes.
// Solo se mira este caso: los episodios cálidos agrupados (olas de calor en Canarias) y el frío invernal (febrero de 1956) son reales.
const COLD_Z = 3.5;
const COLD_DAYS = 4;
function dropColdSummerMonths(days) {
  const byMonth = Array.from({ length: 12 }, () => []);
  for (const day of days) if (day.tmin !== null) byMonth[day.month - 1].push(day.tmin);
  const moments = byMonth.map((values) => {
    if (values.length < 300) return null;
    const m = mean(values);
    return { mean: m, sd: Math.sqrt(mean(values.map((v) => (v - m) ** 2))) };
  });
  const counts = new Map();
  for (const day of days) {
    const mo = moments[day.month - 1];
    if (day.month < 5 || day.month > 10 || day.tmin === null || !mo || !mo.sd) continue;
    if ((day.tmin - mo.mean) / mo.sd <= -COLD_Z) counts.set(day.date.slice(0, 7), (counts.get(day.date.slice(0, 7)) || 0) + 1);
  }
  const bad = new Set([...counts].filter(([, n]) => n >= COLD_DAYS).map(([key]) => key));
  if (!bad.size) return;
  for (const day of days) if (bad.has(day.date.slice(0, 7))) day.tmin = null;
}

function consecutive(days, index, step) {
  const other = days[index + step];
  if (!other) return null;
  const gap = (Date.parse(other.date) - Date.parse(days[index].date)) / 86400000;
  return gap === step ? other : null;
}

// ---------- Récords, clima mes a mes y días de calor ----------

function better(current, value, higher) {
  return current === null || (higher ? value > current.value : value < current.value);
}

function records(days) {
  const out = { tmaxMax: null, tminMin: null, tminMax: null, precMax: null };
  for (const day of days) {
    if (day.tmax !== null && better(out.tmaxMax, day.tmax, true)) out.tmaxMax = { value: day.tmax, date: day.date };
    if (day.tmin !== null && better(out.tminMin, day.tmin, false)) out.tminMin = { value: day.tmin, date: day.date };
    if (day.tmin !== null && better(out.tminMax, day.tmin, true)) out.tminMax = { value: day.tmin, date: day.date };
    if (day.prec !== null && day.prec > 0 && better(out.precMax, day.prec, true)) out.precMax = { value: day.prec, date: day.date };
  }
  return out;
}

// Récord de cada mes: [{ tmaxMax: { value, date }, tminMin: { value, date } }] (índice 0 = enero).
function monthlyRecords(days) {
  const months = Array.from({ length: 12 }, () => ({ tmaxMax: null, tminMin: null }));
  for (const day of days) {
    const m = months[day.month - 1];
    if (day.tmax !== null && better(m.tmaxMax, day.tmax, true)) m.tmaxMax = { value: day.tmax, date: day.date };
    if (day.tmin !== null && better(m.tminMin, day.tmin, false)) m.tminMin = { value: day.tmin, date: day.date };
  }
  return months;
}

// Media de máximas, de mínimas y lluvia de cada mes. Usa la normal 1991–2020 si la estación tiene esos años; si no, todo su periodo.
function monthlyClimate(days) {
  const byMonthYear = new Map();
  for (const day of days) {
    const key = `${day.year}-${day.month}`;
    if (!byMonthYear.has(key)) byMonthYear.set(key, { year: day.year, month: day.month, nT: 0, tmax: 0, tmin: 0, prec: 0 });
    const entry = byMonthYear.get(key);
    if (day.tmax !== null && day.tmin !== null) {
      entry.nT += 1;
      entry.tmax += day.tmax;
      entry.tmin += day.tmin;
    }
    // Lluvia: suma de lo medido. AEMET da «Ip» (inapreciable) sin número, y esos días quedan a null: no se escala.
    if (day.prec !== null) entry.prec += day.prec;
  }
  const complete = [...byMonthYear.values()].filter((e) => e.nT >= MIN_DAYS_PER_MONTH && !(e.year === NOW.year && e.month >= NOW.month));

  const inNormal = complete.filter((e) => e.year >= NORMAL[0] && e.year <= NORMAL[1]);
  const countPerMonth = (list) => Array.from({ length: 12 }, (_v, i) => list.filter((e) => e.month === i + 1).length);
  let chosen = null;
  let period = null;
  if (Math.min(...countPerMonth(inNormal)) >= MIN_NORMAL_YEARS) {
    chosen = inNormal;
    period = { from: NORMAL[0], to: NORMAL[1], normal: true };
  } else if (complete.length && Math.min(...countPerMonth(complete)) >= MIN_FALLBACK_YEARS) {
    chosen = complete;
    const years = complete.map((e) => e.year);
    period = { from: Math.min(...years), to: Math.max(...years), normal: false };
  }
  if (!chosen) return null;

  const months = Array.from({ length: 12 }, (_v, i) => {
    const list = chosen.filter((e) => e.month === i + 1);
    return {
      tmax: round(mean(list.map((e) => e.tmax / e.nT))),
      tmin: round(mean(list.map((e) => e.tmin / e.nT))),
      prec: Math.round(mean(list.map((e) => e.prec))),
    };
  });
  return { period, months };
}

// Días de calor, noches tropicales y heladas al año: los primeros 10 años completos frente a los 10 últimos.
function extremeDays(days) {
  const perYear = new Map();
  for (const day of days) {
    if (day.tmax === null || day.tmin === null) continue;
    if (!perYear.has(day.year)) perYear.set(day.year, { year: day.year, n: 0, hot: 0, tropical: 0, frost: 0 });
    const y = perYear.get(day.year);
    y.n += 1;
    if (day.tmax >= 35) y.hot += 1;
    if (day.tmin >= 20) y.tropical += 1;
    if (day.tmin <= 0) y.frost += 1;
  }
  const years = [...perYear.values()].filter((y) => y.year < NOW.year && y.n >= MIN_DAYS_PER_YEAR).sort((a, b) => a.year - b.year);
  if (years.length < MIN_YEARS_COMPARE) return null;
  const first = years.slice(0, COMPARE_YEARS);
  const last = years.slice(-COMPARE_YEARS);
  const avg = (list, key) => round(mean(list.map((y) => y[key])));
  const out = { first: { from: first[0].year, to: first[first.length - 1].year }, last: { from: last[0].year, to: last[last.length - 1].year } };
  for (const key of ["hot", "tropical", "frost"]) out[key] = [avg(first, key), avg(last, key)];
  return out;
}

// Todo lo de una estación: lo de las fichas de capitales más récords, clima mes a mes y días extremos.
function stationStats(id, docs) {
  const summary = summarize(id, annualMeans(docs));
  const days = cleanDays(docs);
  const withData = days.filter((d) => d.tmax !== null || d.tmin !== null || d.prec !== null);
  if (!withData.length) return summary;
  return {
    ...summary,
    firstDate: withData[0].date,
    lastDate: withData[withData.length - 1].date,
    records: records(days),
    monthly: monthlyRecords(days),
    climate: monthlyClimate(days),
    extremes: extremeDays(days),
  };
}

// ¿Valor creíble? Mismos límites que cleanDays(), para quien lee días sueltos (la consulta de /api/dia).
function plausible(key, value) {
  return isNum(value) && value >= LIMITS[key][0] && value <= LIMITS[key][1];
}

// ---------- Récords de cada día del calendario (efeméride de Bluesky) ----------

// Récord de máxima y de mínima de cada día del calendario («MM-DD»), con la media y la desviación de ese día.
// Se calcula como /api/dia (solo límites de plausibilidad), para que el post y la herramienta del «día que naciste»
// den el mismo récord, y solo vale si además:
//  - pasa el control de calidad completo (cleanDays): el mismo valor y el mismo año siguen siendo el récord;
//  - algún día vecino del mismo año confirma el episodio (a menos de 6 °C): un día suelto podría ser un error de transcripción.
const DAY_MIN_YEARS = 30;
const DAY_NEIGHBOUR = 6;
function calendarRecords(docs) {
  const days = cleanDays(docs);
  const cleanByDate = new Map(days.map((day, index) => [day.date, index]));
  const raw = new Map(); // MM-DD → { tmax: [{ year, value }], tmin: [...] }
  for (const doc of docs) {
    for (const [monthDay, row] of Object.entries(doc.rows || {})) {
      if (!row) continue;
      if (!raw.has(monthDay)) raw.set(monthDay, { tmax: [], tmin: [] });
      for (const key of ["tmax", "tmin"]) if (plausible(key, row[key])) raw.get(monthDay)[key].push({ year: doc.year, value: row[key] });
    }
  }
  const out = {};
  for (const [monthDay, lists] of raw) {
    const entry = {};
    for (const key of ["tmax", "tmin"]) {
      const list = lists[key];
      if (list.length < DAY_MIN_YEARS) continue;
      const higher = key === "tmax";
      const best = list.reduce((a, b) => (higher ? b.value > a.value : b.value < a.value) ? b : a);
      const index = cleanByDate.get(`${best.year}-${monthDay}`);
      const day = index === undefined ? null : days[index];
      if (!day || day[key] !== best.value) continue; // el control de calidad lo descarta
      const confirmed = [-1, 1].some((step) => {
        const other = consecutive(days, index, step);
        return other && other[key] !== null && Math.abs(other[key] - best.value) <= DAY_NEIGHBOUR;
      });
      if (!confirmed) continue;
      const m = mean(list.map((y) => y.value));
      const sd = Math.sqrt(mean(list.map((y) => (y.value - m) ** 2)));
      if (!sd) continue;
      entry[key] = {
        value: best.value,
        year: best.year,
        mean: round(m),
        z: round(Math.abs(best.value - m) / sd, 2),
        years: list.length,
        firstYear: Math.min(...list.map((y) => y.year)),
      };
    }
    if (entry.tmax || entry.tmin) out[monthDay] = entry;
  }
  return out;
}

module.exports = { MIN_DAYS_PER_YEAR, annualMeans, summarize, cleanDays, stationStats, plausible, calendarRecords };
