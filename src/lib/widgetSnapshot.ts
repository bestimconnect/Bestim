import { format } from 'date-fns';
import { ar as arLocale, enUS } from 'date-fns/locale';

import { carHealth } from './health';
import { buildParts, SOON_DISTANCE, type TrackedRow, type Unit } from './parts';
import type { Expense, Vehicle } from './queries';

// The small JSON that the home-screen widgets read (iOS: expo-widgets props; Android: a file the widget task reads).
// Widgets never hold a login: the app builds this from its own query data and pushes it (src/widgets/sync.ts) on every
// data change, on foreground and after every save. What a widget may do by itself (raise the km, mark a service
// done, snooze) goes through `api` with a limited widget key (supabase/migrations/20261023120000_widget_keys.sql).
// All text is already in the app language. Distances stay numbers so a widget can update "km left" after a km change.
// Pure (no RN imports).

export type WidgetLang = 'ar' | 'en';
export type WidgetPart = {
  id: string; // tracked item id (widget_action p_service)
  name: string;
  state: 'ok' | 'soon' | 'overdue';
  kmLeft: number | null; // negative = overdue by that much
  daysLeft: number | null;
  by: 'km' | 'days'; // which of the two is closer to due (the one the label shows)
  art: string; // English service name (partArt key), resolved to a file by sync.ts
  remote: string | null; // catalog picture path for this state, when the catalog has one
  img: string | null; // file:// path in the shared widget folder (filled by sync.ts)
};
export type WidgetSpend = { label: string; total: string; currency: string; fuel: number; maintenance: number; other: number }; // shares 0..1
export type WidgetCar = {
  id: string;
  name: string;
  type: string; // vehicle_type, resolved to a car picture by sync.ts
  img: string | null; // file:// path (filled by sync.ts)
  km: number;
  unit: string; // "km" / "كم"
  ageLabel: string; // "تأكيد منذ 3 أيام"
  health: number | null;
  parts: WidgetPart[]; // up to 5, most urgent first, snoozed ones left out
  spend: WidgetSpend;
};
export type WidgetApi = { url: string; anon: string; key: string };
export type WidgetSnapshot = {
  v: 2;
  updated: number;
  lang: WidgetLang;
  cars: WidgetCar[]; // empty = nothing to show (signed out or no car yet)
  sel: number; // which car the widgets show; the owner flips it on the widget
  api: WidgetApi | null; // null until the app has a widget key
  theme?: 'light' | 'dark'; // the app's own theme (Account > Appearance), not the phone's: widgets follow it on both systems
  soonKm: number; // a part is "soon" at or below this many km left (parts.ts)
  s: Record<keyof typeof STRINGS.en, string>; // labels
};

// Own dictionary (widgets run outside i18next; the locale files are shared with the app).
const STRINGS = {
  ar: { next: 'الصيانة القادمة', health: 'صحة السيارة', odometer: 'عداد', edit: 'تعديل', voice: 'سجّل بصوتك', scan: 'صوّر العداد', fuel: 'بنزين', expense: 'مصروف', quick: 'اختصارات سريعة', fuelOther: 'بنزين', maint: 'صيانة', other: 'أخرى', allOk: 'كل شيء على ما يرام', open: 'افتح بستيم', done: 'تمّت', snooze: 'بعد أسبوع', save: 'حفظ', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ ✓', retry: 'أعد المحاولة', offline: 'تعذّر الاتصال', late: 'متأخر', left: 'باقي', days: 'يوم', km: 'كم', mi: 'ميل' },
  en: { next: 'Next service', health: 'Car health', odometer: 'Odometer', edit: 'Edit', voice: 'Log by voice', scan: 'Scan odometer', fuel: 'Fuel', expense: 'Expense', quick: 'Quick actions', fuelOther: 'Fuel', maint: 'Service', other: 'Other', allOk: 'All on schedule', open: 'Open Bestim', done: 'Done', snooze: 'Snooze 1 week', save: 'Save', saving: 'Saving…', saved: 'Saved ✓', retry: 'Retry', offline: 'No connection', late: 'late', left: 'left', days: 'd', km: 'km', mi: 'mi' },
} as const;

const n = (x: number) => Math.round(x).toLocaleString('en-US');
const CURRENCY = { EGP: { ar: 'جنيه مصري', en: 'EGP' } } as const;

const ago = (lang: WidgetLang, days: number) =>
  lang === 'ar' ? (days < 1 ? 'تأكيد اليوم' : days === 1 ? 'تأكيد أمس' : `تأكيد منذ ${n(days)} يوم`) : days < 1 ? 'Confirmed today' : `Confirmed ${days}d ago`;

export type CarInput = {
  vehicle: Vehicle;
  name: string; // vehicleName(vehicle) in the app language
  rows: TrackedRow[]; // the car's tracked items (fetchTrackedRows)
  expenses: Expense[]; // all of the owner's; filtered here
};

export function buildCar(i: CarInput, lang: WidgetLang, now: Date): WidgetCar {
  const v = i.vehicle;
  const unit = v.odometer_unit as Unit;
  const parts = buildParts(v, i.rows, now); // the same parts as Home (src/lib/parts.ts)
  const h = carHealth(parts);

  const top = parts
    .filter((p) => !p.snoozedUntil)
    .slice(0, 5)
    .map((p): WidgetPart => {
      const st = p.status;
      const kmFraction = st.remainingKm != null && p.intervalKm ? st.remainingKm / p.intervalKm : Infinity;
      const art = i.rows.find((r) => r.id === p.id)?.job_types?.service_type_job_map.find((m) => m.service_types?.name_en === p.art)?.service_types;
      const remote = (st.state === 'overdue' ? art?.image_late : st.state === 'soon' ? art?.image_soon : art?.image_ok) ?? null;
      return {
        id: p.id,
        name: lang === 'ar' ? p.name_ar : p.name_en,
        state: st.state,
        kmLeft: st.remainingKm,
        daysLeft: st.remainingDays,
        by: st.remainingKm != null && kmFraction <= st.urgency ? 'km' : 'days', // same division as partStatus
        art: p.art ?? '',
        remote,
        img: null,
      };
    });

  const month = format(now, 'yyyy-MM');
  const mine = i.expenses.filter((e) => e.vehicle_id === v.id && e.expense_date.startsWith(month));
  const sum = (f: (e: Expense) => boolean) => mine.filter(f).reduce((t, e) => t + Number(e.amount), 0);
  const total = sum(() => true);
  const fuel = sum((e) => e.category === 'fuel');
  const maintenance = sum((e) => e.category === 'maintenance');
  const code = mine[0]?.currency ?? 'EGP';
  const days = v.odometer_updated_at ? Math.floor((+now - +new Date(v.odometer_updated_at)) / 86_400_000) : 0;
  const s = STRINGS[lang];

  return {
    id: v.id,
    name: i.name,
    type: v.vehicle_type,
    img: null,
    km: v.current_odometer,
    unit: unit === 'mi' ? s.mi : s.km,
    ageLabel: ago(lang, days),
    health: h.score,
    parts: top,
    spend: {
      label: lang === 'ar' ? `مصاريف ${format(now, 'LLLL', { locale: arLocale })}` : `${format(now, 'LLLL', { locale: enUS })} spend`,
      total: n(total),
      currency: CURRENCY[code as keyof typeof CURRENCY]?.[lang] ?? code,
      fuel: total ? fuel / total : 0,
      maintenance: total ? maintenance / total : 0,
      other: total ? (total - fuel - maintenance) / total : 0,
    },
  };
}

export function buildSnapshot(cars: CarInput[], lang: WidgetLang, api: WidgetApi | null, sel = 0, now = new Date(), theme: 'light' | 'dark' = 'light'): WidgetSnapshot {
  return {
    v: 2,
    updated: +now,
    lang,
    cars: cars.map((c) => buildCar(c, lang, now)),
    sel: Math.min(Math.max(sel, 0), Math.max(cars.length - 1, 0)),
    api,
    theme,
    soonKm: SOON_DISTANCE.km,
    s: STRINGS[lang],
  };
}

/** What the widgets show before the app has written anything, and after sign-out. */
export const emptySnapshot = (lang: WidgetLang): WidgetSnapshot => ({ v: 2, updated: Date.now(), lang, cars: [], sel: 0, api: null, soonKm: SOON_DISTANCE.km, s: STRINGS[lang] });

