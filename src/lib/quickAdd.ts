// Pure, so `node --experimental-strip-types src/lib/quickAdd.check.ts` can run it.

/** A record stays freely editable for 24 hours after it was created; later changes need a reason (the database enforces the same). */
export const isFresh = (createdAt: string, now = Date.now()) => now - Date.parse(createdAt) < 24 * 60 * 60 * 1000;
