const onePoint = (v: string) => v.replace(/\./g, (m, i) => (v.indexOf('.') === i ? m : '')); // only the first point stays
const commas = (s: string) => s.split(',').length - 1;

export type NumKind = 'reading' | 'money' | 'liters';
/** The biggest value each kind can save: readings 7 digits, money numeric(10,2), litres numeric(7,2). A key past it is ignored. */
export const NUM_MAX: Record<NumKind, number> = { reading: 9_999_999, money: 99_999_999.99, liters: 99_999.99 };

/** What the field shows: thousands grouped ("87450" → "87,450"). A value with a comma the owner typed (maybe a decimal comma) shows as typed. */
export const shown = (v: string) => (v.includes(',') ? v : v.replace(/^\d+/, (d) => d.replace(/\B(?=(\d{3})+$)/g, ',')));

/**
 * What a number field keeps while typing (`prev` = the value before this key). Arabic-Indic digits become Latin, `٫` is the decimal point,
 * `٬` (thousands) is dropped, `،` counts as a comma. The grouping commas `shown()` added are dropped; in money/litres a comma the owner
 * typed is kept as typed: "1,00" is ambiguous until the next key, so num() decides on save (BUG-009). Past NUM_MAX the key is ignored.
 */
export const clean = (s: string, kind: NumKind = 'reading', prev = '') => {
  const dec = kind !== 'reading';
  let v = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٫/g, '.')
    .replace(/،/g, ',')
    .replace(dec ? /[^\d.,]/g : /\D/g, '');
  if (dec) {
    const before = shown(prev);
    if (commas(before) > commas(prev)) {
      const typed = commas(v) > commas(before) ? v.lastIndexOf(',') : -1; // a comma just typed: the last one
      v = v.replace(/,/g, (m, i) => (i === typed ? m : ''));
    }
    v = onePoint(v);
  }
  v = v.slice(0, 15);
  return num(v) > NUM_MAX[kind] ? prev : v;
};

/** A typed amount as a number: a comma before exactly 3 digits groups thousands ("1,000" = 1000), any other comma is the decimal point ("12,5" = 12.5). Junk = 0. */
export const num = (s: string) => Number(onePoint(s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/،/g, ',').replace(/[^\d.,]/g, '').replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.'))) || 0;

/** No phone-number or one-time-code suggestion over a number keyboard (#83, C#6). */
export const noAutofill = { autoComplete: 'off', textContentType: 'none' } as const;

/** The word on the iPhone number-pad toolbar (set from i18n, so this file stays loadable by the plain-node checks). */
let doneLabel = 'Done';
export const setDoneLabel = (s: string) => { doneLabel = s; };

/** The props of a number field: grouped while typing, cleaned and capped, no autofill. `set` gets the clean value (no grouping commas). */
export const numField = (value: string, set: (v: string) => void, kind: NumKind = 'reading') =>
  ({
    value: shown(value),
    onChangeText: (v: string) => set(clean(v, kind, value)),
    keyboardType: kind === 'reading' ? 'number-pad' : 'decimal-pad',
    // Number pads have no return key: with returnKeyType iOS adds its own Done toolbar to each field (P8-I08).
    returnKeyType: 'done',
    inputAccessoryViewButtonLabel: doneLabel,
    ...noAutofill,
  }) as const;
