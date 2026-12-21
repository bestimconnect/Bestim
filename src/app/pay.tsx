import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/PageHeader';
import { SaleLine } from '@/components/SaleLine';
import { Button, Card, Choice, Field, FooterBar, Text } from '@/components/ui';
import { paymentConfig, planLabel, priceText, usePlans } from '@/lib/entitlements';
import { supabase } from '@/lib/supabase';

// The payment page. The PRICE shown is the server's (my_quote): the phone never decides what is charged.
// Paymob: the server opens a payment (create-payment), we show Paymob's secure page in the in-app browser, then wait for the
// server to confirm (Pro is switched on by Paymob's message to the server, never by this screen). Manual: the user sends the
// money, types the reference, an admin approves in the dashboard.
type Step = 'form' | 'checking' | 'paid' | 'failed' | 'waiting' | 'sent';
const platform = Platform.OS === 'ios' ? 'ios' : 'android';

export default function Pay() {
  const { t, i18n } = useTranslation();
  const { plan: planId } = useLocalSearchParams<{ plan?: string }>();
  const queryClient = useQueryClient();
  const plan = usePlans().data?.find((p) => p.id === planId);
  const cfg = useQuery({ queryKey: ['payment_config'], queryFn: paymentConfig });
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  const [reference, setReference] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paymentId = useRef<string | null>(null);

  const quote = useQuery({
    queryKey: ['quote', planId, period, applied],
    enabled: !!planId,
    queryFn: async () => (await supabase.rpc('my_quote', { p_plan: planId!, p_period: period, p_coupon: applied || undefined })).data?.[0] ?? null,
  });
  const q = quote.data;
  const num = (v: number) => v.toLocaleString('en-US');
  const quoteError = q?.error === 'bad_coupon' ? t('pay.badCoupon') : q?.error ? t('pay.cantBuy') : '';

  // After Paymob's page closes: wait up to ~25 s for the server's confirmation.
  const waitForServer = async (closed: boolean) => {
    setStep('checking');
    // L-12: closed by hand = look twice only (Android can report that for a payment that did go through).
    for (let i = 0; i < (closed ? 2 : 12); i++) {
      const { data } = await supabase.from('payments').select('status').eq('id', paymentId.current!).single();
      if (data?.status === 'paid') {
        await queryClient.invalidateQueries({ queryKey: ['entitlements'] });
        void queryClient.invalidateQueries({ queryKey: ['plans'] }); // the first-payment sale is used up
        setStep('paid');
        return router.replace({ pathname: '/pro-welcome', params: { plan: planId } } as unknown as Href);
      }
      if (data && ['failed', 'cancelled', 'rejected'].includes(data.status)) return setStep('failed');
      await new Promise((r) => setTimeout(r, 2000));
    }
    if (closed) {
      await supabase.rpc('cancel_my_payment', { p_payment: paymentId.current! });
      setStep('form');
      return setError(t('pay.notFinished'));
    }
    setStep('waiting'); // slow bank: the plan turns on by itself when the confirmation arrives
  };

  const payWithPaymob = async () => {
    setBusy(true);
    setError('');
    try {
      // L-13: the sale or coupon may have ended while this screen was open: show the new price first.
      const latest = (await quote.refetch()).data;
      if (q && latest && Number(latest.amount) !== Number(q.amount)) {
        setError(t('pay.priceChanged'));
        return setBusy(false);
      }
      const back = Linking.createURL('pay-done'); // bestim://pay-done (bestim-dev:// in the dev app)
      const { data, error: e } = await supabase.functions.invoke('create-payment', { body: { plan: planId, period, coupon: applied || undefined, platform, app: back.split(':')[0] } });
      if (e || !data?.url) throw e ?? new Error('no url');
      paymentId.current = data.payment_id;
      // Closes by itself when Paymob redirects back. Ephemeral = no "wants to sign in" question on iPhone.
      const page = await WebBrowser.openAuthSessionAsync(data.url, back, { preferEphemeralSession: true });
      await waitForServer(page.type !== 'success');
    } catch {
      setError(t('pay.failedStart'));
    }
    setBusy(false);
  };

  const sendManual = async () => {
    setBusy(true);
    setError('');
    const { error: e } = await supabase.rpc('submit_manual_payment', { p_plan: planId!, p_period: period, p_reference: reference, p_coupon: applied, p_platform: platform });
    setBusy(false);
    if (e) return setError(e.message.includes('reference_needed') ? t('pay.referenceNeeded') : e.message.includes('too_many_pending') ? t('pay.tooMany') : t('errors.generic'));
    setStep('sent');
  };

  const provider = cfg.data?.provider;
  const body = (() => {
    if (step === 'checking') return <Text className="text-center text-muted">{t('pay.checking')}</Text>;
    if (step === 'paid') return <Text variant="title" className="text-center">{t('pay.paid')}</Text>;
    if (step === 'failed') return <Text className="text-center text-danger">{t('pay.failed')}</Text>;
    if (step === 'waiting') return <Text className="text-center text-muted">{t('pay.waiting')}</Text>;
    if (step === 'sent') return <Text className="text-center text-muted">{t('pay.sent')}</Text>;
    return null;
  })();

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={['top']}>
      <PageHeader title={t('pay.title')} />
      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-6 pb-6" keyboardShouldPersistTaps="handled">
        {!plan || !cfg.data ? null : provider === 'off' ? <Text className="text-muted">{t('pay.off')}</Text> : step !== 'form' ? body : (
          <>
            <Card className="gap-1 p-4">
              <Text variant="heading">{planLabel(plan)}</Text>
              {plan.price_yearly ? <Choice value={period} onChange={setPeriod} options={[{ value: 'month', label: t('plans.month') }, { value: 'year', label: t('plans.year') }]} /> : null}
              <Text variant="title" style={{ writingDirection: 'ltr' }}>{q ? `${num(Number(q.amount))} ${t('home.currency')}` : priceText(t, plan, period === 'year')}</Text>
              <SaleLine plan={plan} yearly={period === 'year'} />
              <Text variant="caption" className="text-muted">{t(period === 'year' ? 'pay.oneYear' : 'pay.oneMonth')}</Text>
            </Card>
            <View className="flex-row items-end gap-2">
              <View className="flex-1"><Field label={t('pay.coupon')} value={coupon} onChangeText={setCoupon} autoCapitalize="characters" autoCorrect={false} /></View>
              <Button title={t('pay.apply')} variant="secondary" onPress={() => setApplied(coupon.trim().toUpperCase())} />
            </View>
            {applied && q && !q.error && q.coupon ? <Text className="text-ok">{t('pay.couponOk', { code: q.coupon })}</Text> : null}
            {provider === 'manual' ? (
              <Card className="gap-2 p-4">
                <Text>{(i18n.language === 'ar' ? cfg.data.note_ar : cfg.data.note_en) || t('pay.manualDefault')}</Text>
                <Field label={t('pay.reference')} value={reference} onChangeText={setReference} autoCorrect={false} />
              </Card>
            ) : null}
            {error || quoteError ? <Text className="text-danger">{error || quoteError}</Text> : null}
          </>
        )}
      </ScrollView>
      <FooterBar>
        {step === 'form' && provider && provider !== 'off' && plan ? (
          <Button title={t('pay.pay', { amount: q ? num(Number(q.amount)) : '' })} loading={busy} disabled={!q || !!q.error || (provider === 'manual' && reference.trim().length < 3)} onPress={provider === 'paymob' ? payWithPaymob : sendManual} />
        ) : (
          <Button title={t('pay.done')} onPress={() => (step === 'failed' ? setStep('form') : import('expo-router').then((m) => m.router.back()))} />
        )}
      </FooterBar>
    </SafeAreaView>
  );
}
