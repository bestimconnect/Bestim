import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshControl } from 'react-native';

/**
 * Pull-to-refresh for a ScrollView: `<ScrollView showsVerticalScrollIndicator={false} refreshControl={useRefresh()}>`. Refetches what's on screen.
 * `offset` pushes the spinner down on screens that draw under the status bar (Home), where it would hide behind the notch.
 * `tint` recolours the iPhone spinner for a dark top.
 */
export function useRefresh(offset = 0, tint?: string, extra?: () => Promise<unknown>) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([queryClient.refetchQueries({ type: 'active' }).catch(() => {}), extra?.()]); // a failed fetch shows through each screen's own error state
    setRefreshing(false);
  };
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} progressViewOffset={offset} />;
}
