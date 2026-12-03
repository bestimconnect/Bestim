import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { History } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { EmptyState, LoadingState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { supabase } from '@/lib/supabase';

// Old links (bell rows, expenses of old logs) open /log/<id>: every log has a visit copy (legacy_log_id), so forward to it
// (design 3.9). Removed with the cleanup migration.
export default function LogRedirect() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({
    queryKey: ['visits', 'legacy', id],
    queryFn: async () => (await supabase.from('visits').select('id').eq('legacy_log_id', id).maybeSingle()).data?.id ?? null,
  });
  if (q.data) return <Redirect href={{ pathname: '/visit/[id]', params: { id: q.data } }} />;
  if (q.isPending) return <LoadingState />;
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <PageHeader title={t('log.header')} />
      <EmptyState icon={History} title={t('services.emptyVisits')} />
    </SafeAreaView>
  );
}
