# Round 1.3: hand-off (2026-12-18)

All work is on the local branch `release/1.3.0-work` in `bestim-app` and `bestim-landing`. Nothing is pushed, merged, on production, or in a store build.

## What changed (plain language)
- QA round 3: all 4 critical/high app bugs, the medium/low ones and the 4 dashboard bugs are fixed (a few need a real phone to confirm: Android white screen R3-001, Android notification permission R3-027, the Android reconnect bug R3-012/018). Not fixed: R3-006 (blank "Today" box, cause not found), Android push (needs Firebase setup), most "small items".
- Car setup: petrol grade (92 default) and gearbox; fuel prices in the dashboard; litres estimated from the amount.
- Odometer-only voice save shows its own page; the "done" stamp is a small check; widgets follow the app theme.
- Sales: dashboard Plans page, shown in the app and on the website.
- Payments: dashboard Payments page controls everything (Off / Paymob / Manual per platform, Test / Live, methods, coupons, manual approvals, refunds). Default is Off.
- Location (optional switch) and Family car (invite code).

## What Shady / Ahmed must do
1. Paymob card integration ID received 2026-12-18 and set on the dev project as `PAYMOB_CARD_ID_TEST` (wallet, if wanted: `PAYMOB_WALLET_ID_TEST`). Paymob accepts it; test card payment made from the iOS simulator on 2026-12-18: paid, Pro turned on for one month (dev). Since then the app comes back into itself and shows "Welcome to Pro" (Q201); not yet seen after a real payment.
2. In Paymob's dashboard set the transaction callback to `https://btfjrrimrqksylznkglc.supabase.co/functions/v1/paymob-webhook` (dev). For live use the production project's address and the `_LIVE` secrets (`PAYMOB_SECRET_KEY_LIVE`, `PAYMOB_PUBLIC_KEY_LIVE`, `PAYMOB_HMAC_SECRET_LIVE`, `PAYMOB_CARD_ID_LIVE`) after Paymob approves.
3. Push the new migrations to production and deploy `create-payment` and `paymob-webhook` there (production ref `wlepubflnjcguosicuak`). The webhook needs `verify_jwt = false` (already in `config.toml`).
4. New native builds are needed for location (and iOS/Android permission text). Update the App Store privacy answers and Play data-safety form for location.
5. Decide whether payments may be turned on in the iPhone and Android apps (Apple 3.1.1 / Google billing risk). Keep Off until decided.
6. Android push needs Firebase (D-112).
7. Website screenshots with English car names still need re-capturing (see below).

## Not done / known gaps
- **No simulator pass was possible**: Xcode 26.6 on this Mac lists no iPhone simulator as a build destination for the project (the iPhone 17 Pro is booted but not offered). Everything was checked by type check, lint, the locale check, database tests and function tests only; no screen of this round has been looked at on a device. Do a simulator/phone pass before release.
- Not checked against the database: the 20 older RLS tables other than the ones tested; the new code should get an Opus security review of `payments` and `family car` before production.
- Website screenshots (item 10): the English images still show the Arabic car name "الكورولا"; they must be re-captured with a car named in English. Arabic images look fully Arabic.
- Voice-batch saves and offline-queued saves do not record a location point.
- "Added by" on records is not shown (the people list is in the Family car screen).
- The payment flow has been run on the iOS simulator only (odometer photo reading switched off there), not on a real phone or Android.
