// An expense category (expenses.category) → the English name partArt() knows its picture by.
const NAME: Record<string, string> = {
  fuel: 'Fuel',
  parking: 'Parking',
  tolls: 'Tolls',
  insurance: 'Insurance',
  registration: 'Licence renewal',
  wash: 'Car wash',
  parts: 'Spare parts',
  maintenance: 'Repairs',
  other: 'Other',
};
export const categoryArtName = (cat?: string | null) => NAME[cat ?? ''] ?? 'Other';
