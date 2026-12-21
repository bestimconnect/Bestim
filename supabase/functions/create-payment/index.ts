// Starts a Paymob payment. The app sends only { plan, period, coupon, platform }: the PRICE is worked out here (price_quote), never by the phone.
// Secrets (supabase secrets set …), per mode TEST or LIVE: PAYMOB_SECRET_KEY_<MODE>, PAYMOB_PUBLIC_KEY_<MODE>, PAYMOB_CARD_ID_<MODE>,
// optional PAYMOB_WALLET_ID_<MODE>, PAYMOB_INSTAPAY_ID_<MODE>. The secret key never leaves this function.
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = (await createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!).auth.getUser(auth.replace(/^Bearer /i, ''))).data.user;
  if (!user) return json({ error: 'unauthorized' }, 401);
  const b = await req.json().catch(() => null);
  const { plan, period, coupon, platform, app } = (b ?? {}) as Record<string, string | undefined>;
  if (typeof plan !== 'string' || !['month', 'year'].includes(period ?? '') || !['ios', 'android', 'web'].includes(platform ?? '')) return json({ error: 'bad_request' }, 400);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: s } = await db.from('payment_settings').select('provider, mode, methods').eq('platform', platform!).single();
  if (!s || s.provider !== 'paymob') return json({ error: 'payments_off' }, 403);
  const M = s.mode.toUpperCase();
  const secret = Deno.env.get(`PAYMOB_SECRET_KEY_${M}`), pub = Deno.env.get(`PAYMOB_PUBLIC_KEY_${M}`);
  const ids = (s.methods as string[]).map((m) => Number(Deno.env.get(`PAYMOB_${m.toUpperCase()}_ID_${M}`))).filter((n) => Number.isInteger(n) && n > 0);
  if (!secret || !pub || !ids.length) return json({ error: 'not_configured' }, 503);

  const { data: q } = await db.rpc('price_quote', { p_user: user.id, p_plan: plan, p_period: period, p_coupon: coupon ?? null }).single();
  if (!q || q.error) return json({ error: q?.error ?? 'quote' }, 400);

  const { data: pay, error } = await db.from('payments').insert({
    user_id: user.id, plan_id: plan, period, list_amount: q.list_amount, amount: q.amount, sale: q.sale, coupon: q.coupon,
    provider: 'paymob', mode: s.mode, platform,
  }).select('id').single();
  if (error || !pay) return json({ error: 'save' }, 500);

  const cents = Math.round(Number(q.amount) * 100);
  const res = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST',
    headers: { Authorization: `Token ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: cents, currency: 'EGP', payment_methods: ids,
      items: [{ name: `Bestim ${plan} (${period})`, amount: cents, description: 'Bestim subscription', quantity: 1 }],
      billing_data: { first_name: 'Bestim', last_name: 'User', email: user.email ?? 'na@bestim-eg.com', phone_number: 'NA' },
      special_reference: pay.id, // comes back on the webhook as order.merchant_order_id
      notification_url: `${url}/functions/v1/paymob-webhook`,
      // The app comes back into itself (the webhook function bounces to its link); the website has its own page.
      redirection_url: app === 'bestim' || app === 'bestim-dev' ? `${url}/functions/v1/paymob-webhook/back/${app}${platform === 'android' ? '/android' : ''}` : 'https://bestim-eg.com/ar/pay-done',
    }),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok || !out?.client_secret) {
    await db.from('payments').update({ status: 'failed' }).eq('id', pay.id);
    return json({ error: 'paymob' }, 502);
  }
  await db.from('payments').update({ paymob_order_id: String(out.intention_order_id ?? out.id ?? '') || null }).eq('id', pay.id);
  return json({ payment_id: pay.id, url: `https://accept.paymob.com/unifiedcheckout/?publicKey=${pub}&clientSecret=${out.client_secret}` });
});
