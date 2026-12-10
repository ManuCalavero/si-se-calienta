// Artículos de contenido (páginas de texto para buscadores). Se pintan con la misma plantilla que /temperaturas (lib/seo-pages.js).
// Cada cifra lleva su fuente en la lista del final: al actualizar un dato, cambia también «modified».

const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const SOURCES = {
  copernicus: "https://climate.copernicus.eu/copernicus-2025-was-third-hottest-year-record",
  forster: "https://essd.copernicus.org/articles/17/2641/2025/",
  irena: "https://www.irena.org/News/pressreleases/2025/Jul/91-Percent-of-New-Renewable-Projects-Now-Cheaper-Than-Fossil-Fuels-Alternatives",
  unep: "https://www.unep.org/en/publications/report/emissions-gap-report-2025",
  owidDisasters: "https://ourworldindata.org/the-world-has-become-more-resilient-to-disasters-but-investment-is-needed-to-save-more-lives",
  owidBangladesh: "https://ourworldindata.org/data-insights/bangladesh-has-become-much-more-resilient-to-cyclones-saving-many-lives",
  zhao: "https://doi.org/10.1016/S2542-5196(21)00081-4",
  zhu: "https://doi.org/10.1038/nclimate3004",
  myers: "https://doi.org/10.1038/nature13179",
  ree: "https://www.sistemaelectrico-ree.es/",
};

const esperanza = {
  slug: "cambio-climatico-hay-esperanza",
  title: "¿Hay esperanza con el cambio climático? Lo que dicen los datos",
  description:
    "Sí, con matices. La energía solar y la eólica ya son las más baratas, las previsiones de calentamiento han bajado y los desastres matan mucho menos que antes. Lo que ha mejorado y lo que no, con fuentes.",
  published: "2026-11-25",
  modified: "2026-11-25",
  body: `
      <p class="lead">Sí, hay razones para la esperanza. No es un «aquí no pasa nada», pero tampoco el apocalipsis inevitable que a veces se pinta. Los datos de los últimos diez años son mejores de lo que casi nadie esperaba, aunque el problema sigue siendo serio.</p>

      <ul class="key-facts" aria-label="Datos clave">
        <li><strong>41&nbsp;%</strong><span>más barata la solar que la alternativa fósil más barata (2024)</span></li>
        <li><strong>2,8&nbsp;°C</strong><span>de calentamiento previsto con las políticas actuales; hace diez años se hablaba de unos 4&nbsp;°C</span></li>
        <li><strong>×100</strong><span>menos muertes por ciclones en Bangladés que en los años 70</span></li>
        <li><strong>1,5&nbsp;°C</strong><span>por encima del nivel preindustrial, de media, entre 2023 y 2025</span></li>
      </ul>

      <h2>Dónde estamos</h2>
      <p>El calentamiento es real y lo causan sobre todo las emisiones humanas de gases de efecto invernadero. La media de 2023, 2024 y 2025 superó los 1,5&nbsp;°C por encima de la época preindustrial (1850-1900): es la primera vez que ocurre en tres años seguidos. 2024 es el año más cálido registrado, con 1,6&nbsp;°C, y 2025 quedó tercero, según ${ext(SOURCES.copernicus, "Copernicus")}. Si se descuenta la variabilidad natural de cada año, el calentamiento causado por el ser humano ronda los 1,4&nbsp;°C y crece unos 0,27&nbsp;°C por década (${ext(SOURCES.forster, "Forster y otros, 2025")}).</p>
      <p>Sus efectos son claros: olas de calor más frecuentes e intensas, subida del nivel del mar, cambios en las lluvias y presión sobre los ecosistemas. Pero la trayectoria, y la capacidad de respuesta, son bastante mejores de lo que proyectaban muchos escenarios de hace 10 o 15 años.</p>

      <h2>Lo que ha mejorado de verdad</h2>

      <h3>La energía limpia ya es la más barata</h3>
      <p>El coste de la solar y la eólica se ha desplomado. Según la ${ext(SOURCES.irena, "Agencia Internacional de Energías Renovables (IRENA)")}, en 2024 la solar fotovoltaica fue de media un 41&nbsp;% más barata que la alternativa fósil más barata, y la eólica terrestre un 53&nbsp;% más barata. El 91&nbsp;% de las nuevas centrales renovables produce electricidad a menor coste que cualquier central fósil nueva.</p>
      <p>Por eso se instalan récords de potencia año tras año, con China a la cabeza, y las renovables cubren ya casi todo el aumento de la demanda eléctrica mundial. Las baterías y los coches eléctricos siguen el mismo camino. En España, más de la mitad de la electricidad que se genera ya es renovable (${ext(SOURCES.ree, "Red Eléctrica")}).</p>

      <h3>El futuro previsto es menos malo</h3>
      <p>Hace una década, el escenario «sin hacer nada» apuntaba a unos 4&nbsp;°C de calentamiento a final de siglo. El último informe del ${ext(SOURCES.unep, "Programa de la ONU para el Medio Ambiente")} estima 2,8&nbsp;°C con las políticas actuales y entre 2,3 y 2,5&nbsp;°C si los países cumplen lo que han prometido. Sigue siendo demasiado, pero está lejos de los peores escenarios.</p>

      <h3>Los desastres matan mucho menos</h3>
      <p>Las muertes por tormentas, inundaciones y otros desastres naturales han caído de forma drástica en el último siglo, pese a que hay muchos más habitantes (${ext(SOURCES.owidDisasters, "Our World in Data")}). No es que haya menos desastres: es que las predicciones, los sistemas de alerta, las evacuaciones, las infraestructuras y el desarrollo económico salvan muchas más vidas.</p>
      <p>Bangladés es el ejemplo más claro. El ciclón de 1970 mató a más de 300.000 personas y el de 1991, a unas 138.000. El ciclón Sidr, en 2007, a unas 4.200, y los grandes ciclones de los últimos años se han cobrado decenas de vidas, no miles (${ext(SOURCES.owidBangladesh, "Our World in Data")}).</p>

      <h3>El frío mata más que el calor, pero el calor va a más</h3>
      <p>En el estudio más amplio hecho hasta ahora, publicado en ${ext(SOURCES.zhao, "The Lancet Planetary Health")} con datos de 43 países, el frío causaba unas nueve veces más muertes que el calor en el mundo. Un clima más cálido reduce las muertes por frío y aumenta las de calor, así que el balance no es automáticamente catastrófico.</p>
      <p>Eso sí, depende mucho del lugar. En un país caluroso como España el calor ya causa miles de muertes cada verano, y la adaptación (planes de alerta, sombra, refugios climáticos, aire acondicionado, atención a los mayores) es la que marca la diferencia.</p>

      <h3>Más CO₂, más verde, con letra pequeña</h3>
      <p>El CO₂ actúa como fertilizante para las plantas. Desde los años 80, entre una cuarta parte y la mitad de la superficie con vegetación del planeta se ha vuelto más verde, y ese efecto explica buena parte del cambio (${ext(SOURCES.zhu, "Zhu y otros, 2016")}). También ha ayudado a subir el rendimiento de algunos cultivos. Pero no compensa la sequía ni el calor extremo, se va agotando a medida que sube el CO₂ y reduce el contenido de proteínas, hierro y zinc de cereales como el trigo o el arroz (${ext(SOURCES.myers, "Myers y otros, 2014")}).</p>

      <h2>Lo que sigue preocupando</h2>
      <ul>
        <li><strong>Las emisiones siguen subiendo.</strong> Crecen mucho más despacio que antes del Acuerdo de París, pero en 2024 aumentaron un 2,3&nbsp;% y marcaron un nuevo récord (${ext(SOURCES.unep, "PNUMA")}).</li>
        <li><strong>Limitar el calentamiento a 1,5&nbsp;°C ya parece casi imposible.</strong> Lo previsible es superarlo durante la próxima década. Quedarse cerca de 2&nbsp;°C es realista si se mantiene el ritmo de despliegue de energía limpia.</li>
        <li><strong>Hay impactos que no se frenan rápido</strong>, como la pérdida de hielo, la subida del mar o la acidificación de los océanos, e incertidumbre sobre los puntos de no retorno.</li>
        <li><strong>Los daños no se reparten por igual.</strong> Las regiones pobres y las costeras lo pasan peor, y en España el calor extremo es el riesgo más directo para la salud.</li>
      </ul>

      <h2>Por qué la esperanza es realista</h2>
      <p>Cuando hay incentivos y tecnología, las sociedades se adaptan y resuelven problemas. El desarrollo económico reduce la vulnerabilidad: mejores viviendas, sistemas de alerta, agricultura más productiva. Y la tecnología limpia, desde la solar hasta las baterías, ha avanzado más rápido de lo que casi nadie previó.</p>
      <p>No hace falta «salvar el planeta» de forma épica. Hace falta seguir abaratando la energía limpia, desplegarla a gran escala y seguir adaptándose. Cada décima de grado que se evita importa, y también importa que la gente sea más próspera y resistente.</p>
      <p><strong>En resumen:</strong> el calentamiento es un problema serio que hay que gestionar con seriedad, con tecnología, adaptación y reducción de emisiones, sin pánico y sin negarlo. Hay motivos sólidos para el optimismo, y salen de los datos.</p>

      <aside class="cta">
        <h2>¿Y en tu ciudad?</h2>
        <p>Compara la temperatura de cualquier día del año con ese mismo día en el pasado, con datos de AEMET desde hace décadas. Por ejemplo, en <a href="/estacion/madrid-retiro">Madrid</a>, <a href="/estacion/sevilla-aeropuerto">Sevilla</a> o <a href="/estacion/barcelona-fabra">Barcelona</a>.</p>
        <p class="cta-links"><a class="button" href="/">Abrir el mapa</a> <a href="/temperaturas">Ver todas las capitales</a></p>
      </aside>

      <p class="note">Y si te gustan los tópicos: ¿se cumple aquello de <a href="/madrid-nueve-meses-de-invierno-tres-de-infierno">«nueve meses de invierno y tres de infierno»</a> en Madrid? ¿<a href="/a-coruna-llueve-mucho">Llueve tanto en A Coruña</a> como dicen? Lo comprobamos con datos.</p>

      <section class="sources" aria-labelledby="fuentes">
        <h2 id="fuentes">Fuentes</h2>
        <ol>
          <li>Copernicus Climate Change Service. ${ext(SOURCES.copernicus, "2025 fue el tercer año más cálido registrado")} (enero de 2026).</li>
          <li>Forster, P. M. y otros. ${ext(SOURCES.forster, "Indicators of Global Climate Change 2024")}. <em>Earth System Science Data</em>, 2025.</li>
          <li>IRENA. ${ext(SOURCES.irena, "Renewable Power Generation Costs in 2024")} (julio de 2025).</li>
          <li>PNUMA. ${ext(SOURCES.unep, "Emissions Gap Report 2025")} (noviembre de 2025).</li>
          <li>Our World in Data. ${ext(SOURCES.owidDisasters, "El mundo es más resistente a los desastres")} y ${ext(SOURCES.owidBangladesh, "Bangladés y los ciclones")}.</li>
          <li>Zhao, Q. y otros. ${ext(SOURCES.zhao, "Global, regional, and national burden of mortality associated with non-optimal ambient temperatures")}. <em>The Lancet Planetary Health</em>, 2021.</li>
          <li>Zhu, Z. y otros. ${ext(SOURCES.zhu, "Greening of the Earth and its drivers")}. <em>Nature Climate Change</em>, 2016.</li>
          <li>Myers, S. S. y otros. ${ext(SOURCES.myers, "Increasing CO₂ threatens human nutrition")}. <em>Nature</em>, 2014.</li>
          <li>Red Eléctrica. ${ext(SOURCES.ree, "Datos del sistema eléctrico español")}.</li>
        </ol>
      </section>`,
};

// Guía práctica para descargar el histórico de AEMET. Los pasos y límites son los que usa este proyecto para cargar sus datos
// (server.js y scripts/load-stations.js): si AEMET cambia su API, revisar también esta página y su «modified».
const AEMET_LINKS = {
  inicio: "https://opendata.aemet.es/centrodedescargas/inicio",
  datosGob: "https://datos.gob.es/es/catalogo/e05068001-datos-climaticos-observaciones-validadas",
  aemetOpenData: "https://www.aemet.es/es/datos_abiertos/AEMET_OpenData",
};

const descargar = {
  slug: "descargar-datos-historicos-aemet",
  title: "Cómo descargar datos históricos de AEMET, paso a paso",
  seoTitle: "Descargar datos históricos de AEMET: guía paso a paso",
  description:
    "Tres formas de conseguir el histórico de temperaturas y lluvia de AEMET: consultarlo sin registro, descargarlo desde AEMET OpenData o automatizarlo con su API, con un ejemplo en Python.",
  published: "2026-12-10",
  modified: "2026-12-10",
  parent: { name: "Histórico AEMET", path: "/historico-aemet" },
  body: `
      <p class="lead">AEMET publica gratis los datos diarios de sus estaciones desde 1920: temperatura máxima, mínima y media, lluvia y más. Se descargan desde AEMET OpenData, con una clave gratuita. Si solo quieres consultarlos, sin registro, tienes los de cientos de estaciones en el <a href="/historico-aemet">histórico de AEMET</a> de esta web.</p>

      <ul class="key-facts" aria-label="Datos clave">
        <li><strong>1920</strong><span>primer año con datos diarios en AEMET OpenData</span></li>
        <li><strong>6&nbsp;meses</strong><span>como mucho en cada petición de datos diarios de una estación</span></li>
        <li><strong>Gratis</strong><span>con una clave que se pide con el correo electrónico</span></li>
      </ul>

      <h2>1. Consultarlo sin descargar nada</h2>
      <p>Si quieres saber cuál es el récord de temperatura de una estación, su clima mes a mes o cómo ha cambiado, no hace falta descargar datos. En el <a href="/historico-aemet">histórico de AEMET por provincia</a> cada estación tiene su ficha con esas cifras ya calculadas, y en <a href="/que-tiempo-hizo-el-dia-que-naciste">¿qué tiempo hizo el día que naciste?</a> puedes consultar cualquier día desde 1920. En la pestaña «Tabla» de cada ficha puedes bajar en CSV un día del año, año a año.</p>

      <h2>2. Descargarlo desde la web de AEMET OpenData</h2>
      <ol>
        <li>Entra en el ${ext(AEMET_LINKS.inicio, "centro de descargas de AEMET OpenData")}.</li>
        <li>En «Obtención de API Key», pulsa «Solicitar» y escribe tu correo. Te llega la clave por email; acepta las condiciones de reutilización.</li>
        <li>Elige «Acceso General», luego los valores climatológicos y las climatologías diarias.</li>
        <li>Indica las fechas (como mucho seis meses) y la estación y, si te la pide, pega tu clave.</li>
        <li>Descarga el resultado: es un archivo JSON con una fila por día.</li>
      </ol>
      <p>Para una serie larga son muchas descargas de seis meses. A partir de unos pocos años compensa la opción 3.</p>

      <h2>3. Automatizarlo con la API</h2>
      <p>Con «Acceso Desarrolladores» la misma clave sirve para pedir los datos desde un programa. Cada petición va en dos pasos: la primera respuesta no trae los datos, sino un enlace (<code>datos</code>) desde el que se descargan. Este ejemplo en Python baja los datos diarios de Madrid, Retiro (indicativo 3195) de cinco años, en tramos de seis meses, y los guarda en CSV:</p>
      <pre><code>import time
import requests
import pandas as pd

API_KEY = "tu_clave"
BASE = "https://opendata.aemet.es/opendata/api"
ESTACION = "3195"  # Madrid, Retiro

def diarios(inicio, fin):
    url = (f"{BASE}/valores/climatologicos/diarios/datos/fechaini/{inicio}T00:00:00UTC"
           f"/fechafin/{fin}T23:59:59UTC/estacion/{ESTACION}")
    paso1 = requests.get(url, params={"api_key": API_KEY}, timeout=60).json()
    if paso1.get("estado") == 404:  # sin datos en esas fechas
        return []
    paso2 = requests.get(paso1["datos"], timeout=60)
    paso2.encoding = "iso-8859-15"  # AEMET no envía los datos en UTF-8
    return paso2.json()

filas = []
for year in range(2020, 2025):
    for inicio, fin in ((f"{year}-01-01", f"{year}-06-30"), (f"{year}-07-01", f"{year}-12-31")):
        filas += diarios(inicio, fin)
        time.sleep(2)  # sin prisa: AEMET limita las peticiones por minuto

df = pd.DataFrame(filas)
for col in ["tmax", "tmin", "tmed", "prec"]:
    # Decimales con coma; «Ip» (lluvia inapreciable) queda vacío
    df[col] = pd.to_numeric(df[col].astype(str).str.replace(",", "."), errors="coerce")
df.to_csv("madrid_retiro.csv", index=False)</code></pre>

      <h2>Lo que conviene saber</h2>
      <ul>
        <li><strong>El indicativo de la estación.</strong> Cada estación tiene un código: 3195 es Madrid, Retiro; 5783, Sevilla Aeropuerto. Lo tienes en la cabecera de cada ficha de esta web, y la lista completa en el inventario de estaciones de la API (<code>/valores/climatologicos/inventarioestaciones/todasestaciones</code>).</li>
        <li><strong>Los números llevan coma decimal</strong> y vienen como texto («23,4»). La lluvia inapreciable aparece como «Ip», no como cero.</li>
        <li><strong>Límite de peticiones.</strong> Si pides demasiado seguido, AEMET responde con un error 429: espera un minuto y sigue.</li>
        <li><strong>Los últimos días tardan.</strong> Los datos diarios validados aparecen con unos días de retraso y pueden cambiar al revisarse.</li>
        <li><strong>Cada estación empieza en un año.</strong> Muy pocas llegan a 1920; muchas son de los años 80 o posteriores, y algunas ya no miden.</li>
        <li><strong>Reutilización.</strong> Los datos son de uso libre y gratuito; AEMET pide que se cite como fuente.</li>
      </ul>

      <aside class="cta">
        <h2>¿Solo quieres las cifras?</h2>
        <p>Récords, clima mes a mes y cómo ha cambiado cada sitio, ya calculados para cientos de estaciones.</p>
        <p class="cta-links"><a class="button" href="/historico-aemet">Ver el histórico de AEMET</a> <a href="/records-temperatura-espana">Récords de temperatura en España</a></p>
      </aside>

      <p class="note">secalienta.com es un proyecto independiente, no una web de AEMET. Esta guía resume cómo descargamos nosotros los datos para esta web.</p>

      <section class="sources" aria-labelledby="fuentes">
        <h2 id="fuentes">Fuentes</h2>
        <ol>
          <li>AEMET. ${ext(AEMET_LINKS.inicio, "Centro de descargas de AEMET OpenData")} y ${ext(AEMET_LINKS.aemetOpenData, "presentación de AEMET OpenData")}.</li>
          <li>datos.gob.es. ${ext(AEMET_LINKS.datosGob, "Datos climáticos: observaciones validadas")}.</li>
        </ol>
      </section>`,
};

const { CITY_ARTICLES } = require("./city-articles");

const ARTICLES = [esperanza, descargar, ...CITY_ARTICLES];
const bySlug = new Map(ARTICLES.map((article) => [article.slug, article]));

module.exports = { ARTICLES, getArticle: (slug) => bySlug.get(slug) || null };
