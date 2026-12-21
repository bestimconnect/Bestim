// Turns what a user said (the recording, or its text) into a list of records for the review screen
// (capture/review-all). The app saves nothing until the user confirms, and every save goes through RLS,
// so this function only reads the user's data and returns suggestions.
//
// The understanding itself (the instructions and the two AI services) lives in understand.ts.
// Secrets (supabase secrets set …): VOICE_PROVIDER picks the service, `gemini` (default) or `openai`;
// GEMINI_API_KEY / OPENAI_API_KEY; optionally GEMINI_MODEL / OPENAI_MODEL to switch models, and
// VOICE_DAILY_LIMIT to change the daily safety cap.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { AUDIO_MIME, gemini, grounded, instructions, nearEmpty, openai, OPENAI_FILE, type Said, type Usage } from './understand.ts';

const OPENAI = Deno.env.get('VOICE_PROVIDER') === 'openai';
const DAILY_LIMIT = Number(Deno.env.get('VOICE_DAILY_LIMIT')) || 30; // recordings per user per day (Cairo time); a bad value must never mean "no limit"
const MAX_AUDIO_B64 = 4_000_000; // ≈3 MB of audio: about 90 s of 16 kHz mono WAV
const MAX_TRANSCRIPT = 2000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const t0 = Date.now();
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  // ponytail: a missing content-length passes (refusing it could reject real phones if the gateway streams the body); the gateway caps body size too.
  if (Number(req.headers.get('content-length') ?? 0) > MAX_AUDIO_B64 + 10_000) return json({ error: 'too_large' }, 413);

  const auth = req.headers.get('Authorization') ?? '';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  // Who is asking comes first: the body (up to ~4 MB) is only read for a signed-in, non-guest user.
  const { data: { user } } = await supabase.auth.getUser(auth.replace(/^Bearer /i, ''));
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (user.is_anonymous) return json({ error: 'guest' }, 403); // guests could mint accounts to dodge the daily limit

  // Then everything that does not depend on anything else, at once: what they sent, their cars, our service names.
  // The reads use the user's own token, so RLS decides what they may see.
  const [body, vehicles, services, shared] = await Promise.all([
    req.json().catch(() => null),
    supabase.from('vehicles').select('id, user_id, make, model, year, nickname, vehicle_type, odometer_unit, current_odometer'),
    supabase.from('service_types').select('name_en').not('category_id', 'is', null), // retired services are not offered
    supabase.from('vehicle_members').select('vehicle_id').eq('user_id', user.id), // family cars this person drives
  ]);

  const audio = typeof body?.audio_base64 === 'string' ? body.audio_base64 : '';
  const typed = typeof body?.transcript === 'string' ? body.transcript.trim().slice(0, MAX_TRANSCRIPT) : '';
  const vehicleId = typeof body?.vehicle_id === 'string' ? body.vehicle_id : '';
  if (!vehicleId || (!audio && !typed)) return json({ error: 'bad_request' }, 400);
  if (audio.length > MAX_AUDIO_B64) return json({ error: 'too_large' }, 413);
  if (audio && !Object.hasOwn(AUDIO_MIME, body.mime)) return json({ error: 'bad_request' }, 400);

  if (vehicles.error || services.error || shared.error) return json({ error: 'server' }, 500);
  // Own cars and family cars they drive (Q200: drivers add their own records). Filtered here: an admin's RLS shows every car.
  const own = vehicles.data.filter((v) => v.user_id === user.id || shared.data.some((m) => m.vehicle_id === v.id));
  if (!own.some((v) => v.id === vehicleId)) return json({ error: 'bad_request' }, 400);

  // BUG-008: the phone's recognizer heard next to nothing (old builds send no text with a recording, so they skip this).
  // Nothing is made up and nothing goes to the AI. Same answer shape as a real result, so every app build shows "didn't hear you".
  const nothing = () => json({ transcript: '', records: [], ms: { prep: Date.now() - t0, ai: 0 } });
  if (typed && nearEmpty(typed)) return nothing();

  // NEW-01: check the limit now, charge only for a result with records (below): silence, empty and failed calls are free.
  // ponytail: free failures mean retries can call the AI past the limit; the app's quiet gate (BUG-008) stops most. Add a per-minute cap if the AI bill shows abuse.
  const [used, month, plan] = await Promise.all([
    supabase.rpc('voice_usage_today'),
    supabase.rpc('voice_usage_month'),
    supabase.rpc('my_limit', { p_key: 'voice_per_month' }), // the plan's own limit, per calendar month
  ]);
  if (used.error || month.error) return json({ error: 'server' }, 500);
  // The hidden per-day safety net is not the plan's limit, so it must not show the "month used up" message.
  if (used.data >= DAILY_LIMIT) return json({ error: 'daily_cap' }, 503);
  if (plan.data != null && month.data >= plan.data) return json({ error: 'limit' }, 429);

  // The phone's own text is the fallback when there is no recording (simulator, older Android).
  const said: Said = audio ? { audio, mime: body.mime } : { text: typed };
  // OpenAI cannot read the raw AAC some Android phones record (understand.ts), so those recordings go to Gemini.
  const useOpenai = OPENAI && (!audio || Object.hasOwn(OPENAI_FILE, body.mime));
  const t1 = Date.now();
  // The dashboard's AI usage log (admin_foundation migration). It must never break a recording, so errors are swallowed.
  const logUse = async (ok: boolean, u?: Usage) => {
    try {
      const base = { p_kind: 'voice', p_ok: ok, p_ms: Date.now() - t1 };
      // With token counts when we have them; if the database is not updated yet, fall back to the plain row.
      const r = u ? await supabase.rpc('log_ai_usage', { ...base, p_model: u.model, p_in: u.input, p_audio: u.audio, p_out: u.output }) : { error: true };
      if (r.error) await supabase.rpc('log_ai_usage', base);
    } catch { /* ignore */ }
  };
  try {
    const system = instructions(own, services.data.map((s) => s.name_en), vehicleId, body.lang === 'en' ? 'en' : 'ar');
    const out = useOpenai
      ? await openai(said, system, Deno.env.get('OPENAI_API_KEY')!, Deno.env.get('OPENAI_MODEL') || undefined)
      : await gemini(said, system, Deno.env.get('GEMINI_API_KEY')!, Deno.env.get('GEMINI_MODEL') || undefined);
    await logUse(true, out.usage);
    if (audio && typed && !grounded(String(out.transcript ?? ''), typed)) return nothing(); // BUG-008: the AI wrote words nobody said
    if (out.records?.length) {
      const bumped = await supabase.rpc('bump_voice_usage'); // NEW-01: one credit, only now
      if (bumped.error) console.error('voice usage', bumped.error.message); // the owner still gets their records
    }
    return json({
      transcript: String(out.transcript ?? typed).slice(0, MAX_TRANSCRIPT),
      records: out.records ?? [],
      ms: { prep: t1 - t0, ai: Date.now() - t1 }, // where the wait went: our own checks, then the AI service
    });
  } catch (e) {
    console.error('voice', e instanceof Error ? e.message : e);
    await logUse(false);
    return json({ error: 'ai' }, 502);
  }
});
