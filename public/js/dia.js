// «¿Qué tiempo hizo el día que naciste?» (/que-tiempo-hizo-el-dia-que-naciste).
// La página llega ya con el formulario y la lista de estaciones (cada <option> lleva sus fechas y coordenadas);
// este script consulta /api/dia, pinta el resultado y deja la URL lista para compartir (?fecha=…&estacion=…).
(function () {
  const form = document.getElementById("dia-form");
  if (!form) return;
  const dateInput = document.getElementById("dia-fecha");
  const select = document.getElementById("dia-estacion");
  const hint = document.getElementById("dia-aviso");
  const result = document.getElementById("resultado");
  const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (value) => value.toFixed(1).replace(".", ",");
  const deg = (value) => `${value < 0 ? "−" : ""}${num(Math.abs(value))} °C`;
  const longDate = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return `${d} de ${MONTHS[m - 1]} de ${y}`;
  };
  const dayName = (iso) => {
    const [, m, d] = iso.split("-").map(Number);
    return `${d} de ${MONTHS[m - 1]}`;
  };

  const option = (id) => [...select.options].find((o) => o.value === id) || null;
  const hasDate = (o, iso) => o.dataset.desde <= iso && iso <= o.dataset.hasta;

  function distanceKm(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  // La estación más cercana a la elegida que sí tiene datos de esa fecha.
  function nearestWithDate(from, iso) {
    const here = { lat: Number(from.dataset.lat), lon: Number(from.dataset.lon) };
    let best = null;
    for (const o of select.options) {
      if (o === from || !hasDate(o, iso)) continue;
      const km = distanceKm(here, { lat: Number(o.dataset.lat), lon: Number(o.dataset.lon) });
      if (!best || km < best.km) best = { option: o, km };
    }
    return best;
  }

  function showHint(html) {
    hint.innerHTML = html;
    hint.hidden = !html;
  }

  // Antes de consultar: si la estación no cubre esa fecha, se dice y se ofrece la más cercana que sí.
  function checkRange() {
    const iso = dateInput.value;
    const current = select.selectedOptions[0];
    if (!iso || !current) return showHint("");
    if (hasDate(current, iso)) return showHint("");
    const name = current.textContent.replace(/\s*\(desde \d{4}\)$/, "");
    const range = iso < current.dataset.desde ? `empieza el ${longDate(current.dataset.desde)}` : `tiene datos hasta el ${longDate(current.dataset.hasta)}`;
    const near = nearestWithDate(current, iso);
    const suggestion = near
      ? ` La más cercana con datos de ese día es <button type="button" class="link-button" data-switch="${escapeHtml(near.option.value)}">${escapeHtml(near.option.textContent.replace(/\s*\(desde \d{4}\)$/, ""))}</button>, a ${Math.round(near.km)} km.`
      : "";
    showHint(`La serie de ${escapeHtml(name)} ${range}.${suggestion}`);
  }

  hint.addEventListener("click", (event) => {
    const button = event.target.closest("[data-switch]");
    if (!button) return;
    select.value = button.dataset.switch;
    showHint("");
    lookup();
  });
  dateInput.addEventListener("change", checkRange);
  select.addEventListener("change", checkRange);

  function render(data) {
    const s = data.station;
    const label = `${dayName(data.fecha)}`;
    const parts = [`<h2>${escapeHtml(longDate(data.fecha))} en ${escapeHtml(s.nombre)}</h2>`];
    const d = data.day;
    if (!d) {
      parts.push(`<p>No hay datos de ese día en esta estación: puede ser un hueco de la serie. Prueba con otra estación cercana.</p>`);
    } else {
      const facts = [];
      if (d.tmax !== null) facts.push(`<li><strong>${deg(d.tmax)}</strong><span>máxima</span></li>`);
      if (d.tmin !== null) facts.push(`<li><strong>${deg(d.tmin)}</strong><span>mínima</span></li>`);
      if (d.prec !== null) facts.push(`<li><strong>${d.prec > 0 ? `${num(d.prec)} mm` : "0 mm"}</strong><span>${d.prec > 0 ? "de lluvia" : "no llovió"}</span></li>`);
      parts.push(`<ul class="key-facts">${facts.join("")}</ul>`);

      const lines = [];
      if (data.rank && data.years > 1) {
        const place = data.rank === 1 ? `el ${label} más caluroso` : data.rank === data.years ? `el ${label} más fresco` : `el ${data.rank}.º ${label} más caluroso`;
        lines.push(`Por su máxima, fue ${place} de los ${data.years} años con datos en esta estación (${data.firstYear}–${data.lastYear}).`);
      }
      if (d.tmax !== null && data.meanTmax !== null) {
        const diff = Math.round((d.tmax - data.meanTmax) * 10) / 10;
        const versus = Math.abs(diff) < 0.5 ? "una máxima muy normal para la fecha" : `${num(Math.abs(diff))} °C ${diff > 0 ? "más" : "menos"} de lo habitual`;
        lines.push(`Un ${label} cualquiera llega aquí a ${deg(data.meanTmax)} de máxima${data.meanTmin !== null ? ` y baja a ${deg(data.meanTmin)}` : ""}: ese día hizo ${versus}.`);
      }
      if (data.hottest && data.coldest) {
        lines.push(`El ${label} más caluroso fue el de ${data.hottest.year} (${deg(data.hottest.value)}) y la noche más fría, la de ${data.coldest.year} (${deg(data.coldest.value)}).`);
      }
      parts.push(lines.map((line) => `<p>${line}</p>`).join(""));
    }
    const [, m, dd] = data.fecha.split("-");
    parts.push(
      `<p class="day-actions"><button type="button" class="button" id="dia-compartir">Compartir</button> ` +
        `<a href="/estacion/${encodeURIComponent(s.slug)}?dia=${m}-${dd}">Ver cómo ha cambiado el ${escapeHtml(label)} en ${escapeHtml(s.nombre)}</a></p>`
    );
    result.innerHTML = parts.join("");
    result.hidden = false;
  }

  async function share() {
    const url = location.href;
    const title = document.querySelector("#resultado h2");
    const text = `¿Qué tiempo hizo el ${title ? title.textContent : "día que naciste"}? Míralo en secalienta.com`;
    try {
      if (navigator.share) return await navigator.share({ title: document.title, text, url });
      await navigator.clipboard.writeText(url);
      const button = document.getElementById("dia-compartir");
      if (button) button.textContent = "Enlace copiado";
    } catch (_error) {
      // El usuario canceló o el navegador no deja copiar: no hace falta avisar.
    }
  }

  result.addEventListener("click", (event) => {
    if (event.target.closest("#dia-compartir")) share();
  });

  let pending = null;
  async function lookup() {
    const iso = dateInput.value;
    const id = select.value;
    if (!iso || !id) return;
    const params = new URLSearchParams({ fecha: iso, estacion: id });
    history.replaceState(null, "", `${location.pathname}?${params}#resultado`);
    if (pending) pending.abort();
    pending = new AbortController();
    result.hidden = false;
    result.innerHTML = `<p class="day-loading">Buscando el ${escapeHtml(longDate(iso))}…</p>`;
    try {
      const response = await fetch(`/api/dia?${params}`, { signal: pending.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo consultar");
      render(data);
      result.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      if (error.name === "AbortError") return;
      result.innerHTML = `<p>${escapeHtml(error.message || "No se pudo consultar. Prueba de nuevo.")}</p>`;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    lookup();
  });

  // Enlace compartido o de ejemplo: ?fecha=AAAA-MM-DD&estacion=ID abre ya con el resultado.
  const params = new URLSearchParams(location.search);
  const sharedDate = params.get("fecha");
  const sharedStation = option(String(params.get("estacion") || "").toUpperCase());
  if (sharedStation) select.value = sharedStation.value;
  if (sharedDate && /^\d{4}-\d{2}-\d{2}$/.test(sharedDate)) {
    dateInput.value = sharedDate;
    checkRange();
    lookup();
  }
})();
