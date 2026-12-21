// Paymob "transaction processed" callback. The ONLY thing that switches Pro on for a Paymob payment.
// Order of trust: (1) the HMAC over Paymob's fields must match, (2) the paid amount must equal what we asked for,
// (3) grant_paid_plan() is idempotent and the transaction id is unique, so a repeated message adds nothing.
// Secret: PAYMOB_HMAC_SECRET_TEST / PAYMOB_HMAC_SECRET_LIVE (picked by the mode stored on the payment). verify_jwt = false (config.toml).
import { createClient } from 'npm:@supabase/supabase-js@2';

// Field order is Paymob's, not ours.
const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture',
  'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
const get = (o: unknown, path: string) => path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);

export async function sign(obj: unknown, secret: string) {
  const text = FIELDS.map((f) => String(get(obj, f) ?? '')).join('');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const same = (a: string, b: string) => a.length === b.length && a.split('').reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const ok = (body: unknown = { ok: true }, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  // The payer's browser coming back from Paymob: bounce into the app. Fixed list of schemes, nothing else is read or changed.
  // Android (R4-B-02): Chrome ignores a redirect into an app without a tap, so it goes to the website's page with a button.
  const back = req.method === 'GET' && new URL(req.url).pathname.match(/\/back\/(bestim|bestim-dev)(\/android)?$/);
  if (back) return new Response(null, { status: 302, headers: { Location: back[2] ? `https://bestim-eg.com/ar/pay-done?app=${back[1]}` : `${back[1]}://pay-done` } });
  if (req.method !== 'POST') return ok({ error: 'method' }, 405);
  const given = new URL(req.url).searchParams.get('hmac') ?? '';
  const body = await req.json().catch(() => null);
  const obj = body?.obj;
  const ref = obj?.order?.merchant_order_id; // our payments.id
  if (!obj || typeof ref !== 'string' || !/^[0-9a-f-]{36}$/.test(ref)) return ok({ error: 'bad_request' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: p } = await db.from('payments').select('id, amount, mode, status, provider').eq('id', ref).maybeSingle();
  if (!p || p.provider !== 'paymob') return ok({ error: 'unknown' }, 404);
  const secret = Deno.env.get(`PAYMOB_HMAC_SECRET_${String(p.mode).toUpperCase()}`);
  if (!secret) return ok({ error: 'not_configured' }, 503);
  if (!same(await sign(obj, secret), given.toLowerCase())) return ok({ error: 'bad_hmac' }, 401); // forged or damaged: nothing changes

  if (obj.is_refunded === true || obj.is_voided === true) {
    await db.from('payments').update({ status: 'refunded' }).eq('id', p.id).eq('status', 'paid');
    await db.rpc('end_refunded_plan', { p_payment: p.id });
    return ok();
  }
  if (obj.pending === true) return ok(); // wait for the final message
  if (obj.success !== true) {
    await db.from('payments').update({ status: 'failed', paymob_txn_id: String(obj.id) }).eq('id', p.id).eq('status', 'pending');
    return ok();
  }
  if (Number(obj.amount_cents) !== Math.round(Number(p.amount) * 100) || obj.currency !== 'EGP') return ok({ error: 'amount' }, 409); // paid a different amount: a person looks at it
  const { error } = await db.from('payments').update({ paymob_txn_id: String(obj.id) }).eq('id', p.id);
  if (error) return ok({ ok: true }); // this transaction id was already used: duplicate message, nothing to add
  await db.rpc('grant_paid_plan', { p_payment: p.id });
  return ok();
});
