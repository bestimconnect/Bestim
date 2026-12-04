import { create } from 'zustand';

import type { DraftJob } from '@/lib/visitDraft';
import type { VoiceRecord } from '@/lib/voiceRecords';

// The records one voice recording produced, while the user reviews them (capture/review-all).
// Not persisted: it only lives for one flow. `key` keeps a card's identity when others are removed.
// `jobs`: a maintenance card edited on the form (add-record?batch=) keeps the form's jobs, which then replace the card's own.
export type BatchRecord = VoiceRecord & { key: string; error?: string; jobs?: DraftJob[] };

type VoiceBatch = {
  transcript: string;
  records: BatchRecord[];
  queueId: string | null; // set when the batch came from the offline queue (Q93): saving removes it there
  start: (transcript: string, records: VoiceRecord[], queueId?: string | null) => void;
  update: (key: string, patch: Partial<VoiceRecord> & { error?: string; jobs?: DraftJob[] }) => void;
  remove: (key: string) => void;
};

export const useVoiceBatch = create<VoiceBatch>((set) => ({
  transcript: '',
  records: [],
  queueId: null,
  start: (transcript, records, queueId = null) => set({ transcript, queueId, records: records.map((r, i) => ({ ...r, key: String(i) })) }),
  update: (key, patch) =>
    set((s) => ({ records: s.records.map((r) => (r.key === key ? ({ ...r, ...patch } as BatchRecord) : r)) })),
  remove: (key) => set((s) => ({ records: s.records.filter((r) => r.key !== key) })),
}));
