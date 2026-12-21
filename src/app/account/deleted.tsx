import { useMutation, useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Trash2 } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { upgradeOnLimitError } from '@/lib/entitlements';

import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { toast, toastError } from '@/components/Toast';
import { Button, Card, Text } from '@/components/ui';
import { errorText } from '@/lib/errors';
import { syncNotifications } from '@/lib/notifications';
import { queryClient } from '@/lib/queryClient';
import { refreshRecords } from '@/lib/removeRecord';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

// v2 flow 13 #6 "Recently deleted": cars and visits kept for 30 days, each with a Restore button and the days left.
// Opened from Menu > Recently deleted. Data: my_deleted_items(), restore_vehicle(), restore_visit() (20261121110000_v2_soft_delete.sql).
// Extra columns from 20261205090200_deleted_items_names.sql (until it is pushed they are missing and `title` is used).
type Extra = { title_ar?: string | null; title_en?: string | null; item_date?: string | null; amount?: number | null };
const daysLeft = (purgeAt: string) => Math.max(0, Math.ceil((new Date(purgeAt).getTime() - Date.now()) / 86400000));

export default function DeletedScreen() {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const userId = useSession()?.user.id;
  const list = useQuery({
    queryKey: ['deleted-items', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_deleted_items');
      if (error) throw error;
      return data ?? [];
    },
  });
  const restore = useMutation({
    mutationFn: async (it: { kind: string; id: string }) => {
      const { error } = it.kind === 'vehicle' ? await supabase.rpc('restore_vehicle', { p_vehicle_id: it.id }) : await supabase.rpc('restore_visit', { p_visit_id: it.id });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
      refreshRecords(queryClient); // visits and parts too, or Home and Done stay stale until a restart (BUG-009)
      syncNotifications(); // the restored car's or visit's reminders come back (UX #123)
      toast(t('restore.restored'));
    },
    onError: (e, it) => {
      if (!upgradeOnLimitError(e, it.kind === 'vehicle' ? 'max_cars' : 'max_logs')) toastError(errorText(e) || t('restore.failed')); // L-17
    },
  });
  const items = list.data ?? [];
  if (list.isError && !list.data) return <ErrorState onRetry={list.refetch} retrying={list.isRefetching} />; // not "nothing deleted"
  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top', 'bottom']}>
      <PageHeader title={t('restore.deletedTitle')} />
      <ScrollView showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="gap-3 px-6 pb-6 pt-2">
        <Text variant="caption" className="text-muted">{t('restore.deletedSub')}</Text>
        {items.length === 0 && !list.isPending ? <EmptyState icon={Trash2} title={t('restore.deletedEmpty')} /> : null}
        {items.map((it) => {
          const x = it as typeof it & Extra;
          const facts = [
            t(it.kind === 'vehicle' ? 'restore.kindVehicle' : 'restore.kindVisit'),
            x.item_date ? format(parseISO(x.item_date), 'd MMM yyyy', { locale: isAr ? ar : enUS }) : null,
            x.amount ? `${Number(x.amount).toLocaleString('en-US')} ${t('home.currency')}` : null,
            t('restore.daysLeft', { count: daysLeft(it.purge_at) }),
          ].filter(Boolean);
          return (
          <Card key={`${it.kind}-${it.id}`} className="flex-row items-center gap-3 p-4">
            <View className="flex-1">
              <Text variant="label" numberOfLines={1}>{(isAr ? x.title_ar : x.title_en) || it.title}</Text>
              <Text variant="caption" className="text-muted">{facts.join(' · ')}</Text>
            </View>
            <Button title={t('restore.restoreItem')} size="sm" loading={restore.isPending && restore.variables?.id === it.id} onPress={() => restore.mutate(it)} />
          </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
