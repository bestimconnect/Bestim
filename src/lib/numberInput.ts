const onePoint = (v: string) => v.replace(/\./g, (m, i) => (v.indexOf('.') === i ? m : '')); // only the first point stays

/**
 * What a number field keeps while typing. Arabic-Indic digits become Latin, `٫` is the decimal point, `٬` (thousands) is dropped,
 * `،` counts as a comma. Money fields (dec) keep commas as typed: "1,00" is ambiguous until the next key, so num() decides on save.
 * Capped at 15 characters (BUG-009).
 */
export const clean = (s: string, dec = false) => {
  const v = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٫/g, '.')
    .replace(/،/g, ',')
    .replace(dec ? /[^\d.,]/g : /\D/g, '');
  return (dec ? onePoint(v) : v).slice(0, 15);
};

/** A typed amount as a number: a comma before exactly 3 digits groups thousands ("1,000" = 1000), any other comma is the decimal point ("12,5" = 12.5). Junk = 0. */
export const num = (s: string) => Number(onePoint(clean(s, true).replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.'))) || 0;
