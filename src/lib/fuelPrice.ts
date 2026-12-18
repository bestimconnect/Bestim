import { useQuery } from '@tanstack/react-query';

import { supabase } from './supabase';

/** The petrol price in force for a grade (EGP per litre), set by the admin in the dashboard. null = not set yet or no grade: litres stay empty. Key ['fuel-prices']. */
export function useFuelPrice(grade?: number | null) {
  const q = useQuery({
    queryKey: ['fuel-prices'],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('fuel_prices_now').select('grade,price');
      if (error) throw error;
      return (data ?? []).map((r) => ({ grade: Number(r.grade), price: Number(r.price) }));
    },
  });
  return grade ? (q.data?.find((r) => r.grade === grade)?.price ?? null) : null;
}
