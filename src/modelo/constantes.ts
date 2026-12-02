// Constantes compartidas (port de lectiune/constantes.py)

/** Índice 1–12 → mes en rumano (posición 0 vacía, como el dict de Python). */
export const MESES_RUMANO: readonly string[] = [
  '',
  'ianuarie',
  'februarie',
  'martie',
  'aprilie',
  'mai',
  'iunie',
  'iulie',
  'august',
  'septembrie',
  'octombrie',
  'noiembrie',
  'decembrie',
]

/** Libros: nombre en rumano y slug de biblia.resursecrestine.ro, en orden canónico. */
export const LIBROS_BIBLIA: readonly (readonly [nombre: string, slug: string])[] = [
  ['Geneza', 'geneza'], ['Exodul', 'exodul'], ['Leviticul', 'leviticul'],
  ['Numeri', 'numeri'], ['Deuteronomul', 'deuteronomul'], ['Iosua', 'iosua'],
  ['Judecătorii', 'judecatorii'], ['Rut', 'rut'], ['1 Samuel', '1-samuel'],
  ['2 Samuel', '2-samuel'], ['1 Împărați', '1-imparati'], ['2 Împărați', '2-imparati'],
  ['1 Cronici', '1-cronici'], ['2 Cronici', '2-cronici'], ['Ezra', 'ezra'],
  ['Neemia', 'neemia'], ['Estera', 'estera'], ['Iov', 'iov'], ['Psalmii', 'psalmii'],
  ['Proverbele', 'proverbele'], ['Eclesiastul', 'eclesiastul'],
  ['Cântarea Cântărilor', 'cantarea-cantarilor'], ['Isaia', 'isaia'],
  ['Ieremia', 'ieremia'], ['Plângerile lui Ieremia', 'plangerile-lui-ieremia'],
  ['Ezechiel', 'ezechiel'], ['Daniel', 'daniel'], ['Osea', 'osea'],
  ['Ioel', 'ioel'], ['Amos', 'amos'], ['Obadia', 'obadia'], ['Iona', 'iona'],
  ['Mica', 'mica'], ['Naum', 'naum'], ['Habacuc', 'habacuc'], ['Țefania', 'tefania'],
  ['Hagai', 'hagai'], ['Zaharia', 'zaharia'], ['Maleahi', 'maleahi'],
  ['Matei', 'matei'], ['Marcu', 'marcu'], ['Luca', 'luca'], ['Ioan', 'ioan'],
  ['Faptele Apostolilor', 'faptele-apostolilor'], ['Romani', 'romani'],
  ['1 Corinteni', '1-corinteni'], ['2 Corinteni', '2-corinteni'],
  ['Galateni', 'galateni'], ['Efeseni', 'efeseni'], ['Filipeni', 'filipeni'],
  ['Coloseni', 'coloseni'], ['1 Tesaloniceni', '1-tesaloniceni'],
  ['2 Tesaloniceni', '2-tesaloniceni'], ['1 Timotei', '1-timotei'],
  ['2 Timotei', '2-timotei'], ['Tit', 'tit'], ['Filimon', 'filimon'],
  ['Evrei', 'evrei'], ['Iacov', 'iacov'], ['1 Petru', '1-petru'],
  ['2 Petru', '2-petru'], ['1 Ioan', '1-ioan'], ['2 Ioan', '2-ioan'],
  ['3 Ioan', '3-ioan'], ['Iuda', 'iuda'], ['Apocalipsa', 'apocalipsa'],
]

export const CAPITULOS_POR_LIBRO: Readonly<Record<string, number>> = {
  'geneza': 50, 'exodul': 40, 'leviticul': 27, 'numeri': 36,
  'deuteronomul': 34, 'iosua': 24, 'judecatorii': 21, 'rut': 4,
  '1-samuel': 31, '2-samuel': 24, '1-imparati': 22, '2-imparati': 25,
  '1-cronici': 29, '2-cronici': 36, 'ezra': 10, 'neemia': 13,
  'estera': 10, 'iov': 42, 'psalmii': 150, 'proverbele': 31,
  'eclesiastul': 12, 'cantarea-cantarilor': 8, 'isaia': 66,
  'ieremia': 52, 'plangerile-lui-ieremia': 5, 'ezechiel': 48,
  'daniel': 12, 'osea': 14, 'ioel': 3, 'amos': 9, 'obadia': 1,
  'iona': 4, 'mica': 7, 'naum': 3, 'habacuc': 3, 'tefania': 3,
  'hagai': 2, 'zaharia': 14, 'maleahi': 4,
  'matei': 28, 'marcu': 16, 'luca': 24, 'ioan': 21,
  'faptele-apostolilor': 28, 'romani': 16, '1-corinteni': 16,
  '2-corinteni': 13, 'galateni': 6, 'efeseni': 6, 'filipeni': 4,
  'coloseni': 4, '1-tesaloniceni': 5, '2-tesaloniceni': 3,
  '1-timotei': 6, '2-timotei': 4, 'tit': 3, 'filimon': 1,
  'evrei': 13, 'iacov': 5, '1-petru': 5, '2-petru': 3,
  '1-ioan': 5, '2-ioan': 1, '3-ioan': 1, 'iuda': 1, 'apocalipsa': 22,
}

/** Nombres alternativos de otras ediciones rumanas ("Regi" por "Împărați", "Faptele"...). */
export const ALIAS_LIBROS: Readonly<Record<string, string>> = {
  '1 Regi': '1-imparati',
  '2 Regi': '2-imparati',
  '3 Regi': '1-imparati',
  '4 Regi': '2-imparati',
  'Faptele': 'faptele-apostolilor',
  'Fapte': 'faptele-apostolilor',
}

const DIACRITICOS_RUMANOS: Readonly<Record<string, string>> = {
  'ş': 'ș', 'Ş': 'Ș', // s con cedilla -> s con coma
  'ţ': 'ț', 'Ţ': 'Ț', // t con cedilla -> t con coma
}

/** Unifica las variantes cedilla/coma del rumano para poder comparar. */
export function normalizarDiacriticos(texto: string): string {
  return texto.replace(/[şŞţŢ]/g, (c) => DIACRITICOS_RUMANOS[c] ?? c)
}

/** Cadenas que identifican las páginas que se conservan al filtrar la guía. */
export const CADENAS_PDF: readonly string[] = [
  'Duminică, ', 'Luni, ', 'Marți, ', 'Miercuri, ',
  'Joi, ', 'Vineri, ', 'Sabat după-amiază',
]

export const CADENAS_PDF_NORM: readonly string[] = CADENAS_PDF.map(normalizarDiacriticos)
