import { revokeApple, signOut } from './auth';
import { supabase } from './supabase';

/** Permanent delete: Apple token, receipt and profile photos (except receipts on records that stay), then the account. Ends signed out. */
export async function purgeAccount(userId: string) {
  await revokeApple(); // before anything is deleted: if the user cancels Apple's prompt, nothing is lost
  // L-06: photos on records that stay (someone else's car, or a family car that passes on) are kept.
  const kept = await supabase.rpc('my_receipts_to_keep');
  if (kept.error) throw kept.error;
  const keep = new Set<string>(kept.data);
  for (const bucket of ['receipts', 'avatars']) {
    const all: string[] = [];
    for (let offset = 0; ; offset += 100) {
      const { data: files, error } = await supabase.storage.from(bucket).list(userId, { limit: 100, offset });
      if (error) throw error;
      all.push(...files.map((f) => `${userId}/${f.name}`));
      if (files.length < 100) break;
    }
    const gone = all.filter((f) => !keep.has(f));
    for (let i = 0; i < gone.length; i += 100) {
      const { data: removed, error } = await supabase.storage.from(bucket).remove(gone.slice(i, i + 100));
      if (error || !removed?.length) throw error ?? new Error(`${bucket} not removed`);
    }
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  const [{ useVoiceQueue }, { dropVoice }] = await Promise.all([import('@/stores/voiceQueue'), import('./voiceSend')]);
  useVoiceQueue.getState().items.forEach((i) => dropVoice(i.id)); // the account is gone, so are its recordings
  await signOut();
}
