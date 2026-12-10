// Nombres de AEMET (en mayúsculas) a texto legible: «TALAVERA DE LA REINA» → «Talavera de la Reina».
// Las mismas reglas que titleCase() de public/js/format.js: así el texto del servidor coincide con el que pinta la app y la página no se mueve.

// En minúscula dentro del nombre, salvo al principio o tras una coma, un paréntesis o una barra («Madrid, El Goloso»).
const LOWER_WORDS = new Set(["de", "del", "la", "las", "los", "el", "y", "i", "do", "da", "dos", "das", "en"]);

const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

function titleCase(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/(^|[\s,.\-/(])([\p{L}']+)/gu, (_match, sep, word, offset, whole) => {
      const before = whole.slice(0, offset + sep.length).trimEnd();
      const start = before === "" || /[,(/]$/.test(before);
      if (!start && LOWER_WORDS.has(word)) return sep + word;
      // «Esterri d'Àneu», «L'Estartit»: la partícula elidida y, en mayúscula, la palabra que sigue.
      const elided = word.match(/^([dl])'(.+)$/u);
      if (elided) return `${sep}${start ? elided[1].toUpperCase() : elided[1]}'${capitalize(elided[2])}`;
      return sep + capitalize(word);
    });
}

module.exports = { titleCase };
