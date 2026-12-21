# Product decisions log

Decisions for Bestim made on the founder's behalf while they're away. Scope: Phases 1+2 (auth + onboarding) are closed; Phase 3 (home, guest home screen 36, vehicles, logs, voice) and Phase 4 (reminders tab 21/22/38, expenses 23/24/40) are in scope, per `docs/BESTIM-TECH-PLAN.md` and the phase plans. Phase 5 (account, notifications, export/share, success/offline/error screens, QA; Q33+) is now in scope. Phase 6 (needs the Apple Developer account: Sign in with Apple, server push, TestFlight, store submission, universal links) is not.

Format: one entry per decision — **Q**, **Decision**, **Why**, **Spec for dev**. Append new entries below; don't edit past ones except to mark them superseded.

---

## 2026-09-28

### Q1: Password reset landing (no "set new password" screen in the design)

**Decision:** Add one new screen, `Reset password`, between the email link and login. On success, sign the user out and send them to `/login` with a success note. On an expired/invalid link, send them to `/login` with an error note.

**Why:** The design covers "forgot password" (49) and "check your email" (50) but stops before the actual password change — that step has to exist for the flow to work at all, and `src/lib/session.ts` already has an unused `sessionFromUrl()` helper built for exactly this (parses `bestim://…#access_token=…&type=recovery` and restores the session).

**Spec for dev:**
- New file `src/app/(auth)/reset-password.tsx`. Mirror screen 49's layout exactly: `Header`, icon circle (`bg-mint`, `LockKeyhole`), `Text variant="title"`, muted subtitle, then fields and a primary `Button` (reuse register.tsx's password/confirmPassword `refine` schema).
- Wire the deep link: in `src/app/_layout.tsx`, listen for incoming URLs (`Linking.addEventListener` / initial URL), call `sessionFromUrl(url)`. If it resolves `'recovery'`, `router.push('/reset-password')`.
- On submit: `supabase.auth.updateUser({ password })` → `supabase.auth.signOut()` → `router.replace({ pathname: '/login', params: { resetSuccess: '1' } })`.
- On `sessionFromUrl` throwing (expired/invalid link): `router.replace({ pathname: '/login', params: { resetError: '1' } })`.
- `login.tsx`: if `resetSuccess` param present, show `<Note tone="success" .../>` above the form; if `resetError`, show `<Note tone="warning" .../>`.

Copy:
| Element | AR | EN |
|---|---|---|
| Header title | إعادة تعيين كلمة المرور | Reset password |
| Heading | كلمة مرور جديدة | New password |
| Subtitle | اختر كلمة مرور جديدة لحسابك. | Choose a new password for your account. |
| Field 1 | كلمة المرور الجديدة | New password |
| Field 2 | تأكيد كلمة المرور | Confirm password |
| Button | حفظ كلمة المرور | Save password |
| Login success note | تم تحديث كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن. | Password updated. You can sign in now. |
| Login error note | انتهت صلاحية الرابط. يرجى طلب رابط جديد. | This link has expired. Please request a new one. |

Navigation on success: `/reset-password` → `/login` (signed out, success note).

---

### Q2: Email confirmation landing

**Decision:** No new screen. Wire the same deep-link handler (Q1) to call `sessionFromUrl(url)` for the sign-up confirmation link (`type: 'signup'`) too. Once it sets the session, the existing root gate in `src/app/_layout.tsx` already does the right thing on its own: signed-in + `onboarding_completed === false` → redirect to `/tour-voice`. On an expired/invalid confirmation link, send to `/login` with an error note (same copy/pattern as Q1's reset-error case).

**Why:** Register already ends at screen 50 ("check your email"); the root gate already redirects any signed-in, onboarding-incomplete user to `/tour-voice`. Confirming email just needs to *establish the session* — the routing logic to land them in onboarding already exists and shouldn't be duplicated in a second screen. Smallest scope that's still a complete, trustworthy experience (no dead-end, no "your email is confirmed, now what?" screen the design never specified).

**Spec for dev:**
- In the same `_layout.tsx` deep-link handler from Q1: if `sessionFromUrl(url)` resolves `'signup'`, do nothing extra — just let the existing `ready`/`profile.data` effect run; it will push `/tour-voice`.
- If it throws, `router.replace({ pathname: '/login', params: { resetError: '1' } })` (reuse Q1's error note — same copy works for "link expired," doesn't need to be reworded per link type).
- No new copy needed beyond Q1's error note.

---

### Q3: Screen 05 (first log) — 3-bucket mapping to `service_types`

**Decision:** Show exactly the 3 rows the design specifies, each mapped to one `service_types` row by `name_en`. No 4th "more/all types" option — the third bucket doubles as the catch-all, which the design's own copy and icon already signal.

| Design label (EN) | Design subtitle (EN) | Maps to `service_types.name_en` | Icon match |
|---|---|---|---|
| Engine oil | Oil or filter change | `Oil Change` | `Droplets` ✓ matches seed icon |
| Brakes | Inspection or replacement | `Brake Pad Replacement` | `Disc` ✓ matches seed icon |
| Tires & battery | Or any other maintenance | `General Repair` | `Wrench` ✓ matches seed icon |

**Why:** Confirmed by reading the actual design PNG (`screens/english light screens/Bestim/.../05/Add Vehicle/First Log.png` and the AR equivalent) — the 3 rows' icons aren't tire/battery-specific, they're literally the `Droplets` / `Disc` / `Wrench` icons already sitting on 3 of the 18 seed rows. The third row's own subtitle ("Or any other maintenance") confirms it's meant as the catch-all, so a separate "more" option would be redundant. This keeps the DB and seed untouched — it's a display filter, not a schema change.

**Spec for dev:**
- In `src/app/(onboarding)/first-log.tsx`, filter `serviceTypes.data` to only the 3 rows whose `name_en` is in `['Oil Change', 'Brake Pad Replacement', 'General Repair']`, in that order, instead of listing all 18.
- Remove the `// ponytail: ... regrouping would change the query/data shape` comment once this ships — it's now regrouped, filtering by name is a one-line change, not a shape change.
- Copy for the 3 rows must exactly match the design's `name_ar`/`name_en` + subtitle pairs above (subtitles are UI copy, not stored on `service_types` — add them as i18n strings keyed to the 3 buckets, not derived from the DB row).

---

### Q4: "Continue as guest" on sign-in (30)

**Decision:** Hide the button entirely for this release. Bring it back only when guest home (36) ships in Phase 3.

**Why:** Guest home (36) doesn't exist yet, so tapping it can't land the user "in the app" as a guest — the only options are a fake action or a real one. `src/app/(auth)/login.tsx` currently has it wired to `router.replace('/')`, which just bounces back through the root gate to `/welcome` (no session) — not a loop, but it's a dead-end tap that promises guest browsing and delivers nothing, which reads as broken. Hiding it is more trustworthy than shipping a button that does nothing useful, and it's a straight design-parity trade the founder can reverse in one PR when 36 ships.

**Spec for dev:**
- `src/app/(auth)/login.tsx`: remove (don't just disable) the `continueAsGuest` `Button` and its `ponytail` comment block.
- Leave the `auth.login.continueAsGuest` i18n string in place (both AR/EN) — it'll be reused as-is when guest mode ships.
- No navigation change needed since the button no longer exists.

---

### Q5: Odometer unit choice on screen 04 (Kilometers / Operating hours)

**Decision:** Keep the design's fixed order in both AR and EN — don't mirror it in RTL, even though other `Choice` controls do.

**Why:** The design is consistent about this across both language variants (checked both AR and EN screen-04 PNGs) — it's a deliberate choice, not a missed mirror. Unit toggles read like a fixed technical pairing (km first, then hours) rather than a direction-dependent binary choice like yes/no or male/female, so keeping it stable reduces confusion for anyone who's seen the screen in the other language (e.g. switching app language later).

**Spec for dev:**
- `src/app/(onboarding)/add-odometer.tsx` currently passes `options={['km','h'].map(...)}` straight into the shared `Choice` component, which lays out with `flex-row` — under RTL that auto-mirrors, so today this screen silently mirrors in AR, contradicting the design.
- Fix at the call site only (don't change `Choice`'s default RTL-mirroring behavior — other screens rely on it): wrap this one `Choice` instance in a container with an explicit `style={{ flexDirection: 'row' }}` (or add an opt-out `mirror={false}` prop to `Choice` if a second screen ever needs the same override).
- No copy change; order stays `['km', 'h']` (Kilometers, Operating hours) in both languages.

---

### Q6: Sign in with Apple — deferred (founder decision, 2026-09-28)

**Decision:** Ship Google-only social login for now; the founder will add Apple later.
**Why:** Founder's call. Note App Store Review Guideline 4.8 generally requires Sign in with Apple (or an equivalent privacy-focused login) when an iOS app offers Google login, so add it back before App Store submission.
**Spec for dev:** A complete implementation exists in commit `1450452` (`signInWithApple` in src/lib/auth.ts, `AppleIcon` in BrandIcons.tsx, the login/register buttons). Restore it with `npx expo install expo-apple-authentication`, gate `ios.usesAppleSignIn` + `appleTeamId` on `APPLE_TEAM_ID` in app.config.js, and enable `[auth.external.apple]` (client_id `com.bestim.app`) in supabase/config.toml.

---

### Q7: Screen 32 "Your profile" — where it belongs in the flow

**Decision:** Screen 32 is a universal post-auth gate, not a sign-up step. The root gate in `src/app/_layout.tsx` sends any signed-in user whose `profiles.full_name` is empty to `/profile-setup` first; only once a name is on file does it move on to the existing `onboarding_completed` check (→ `/tour-voice`). `register.tsx` keeps its full name field as-is.

**Why:** Email sign-up (31) already collects full name and the `handle_new_user` trigger writes it to `profiles.full_name`, so an email user who filled the field out correctly has nothing left for screen 32 to do — inserting it unconditionally after sign-up would be a redundant tap before they even reach their inbox. Google sign-in is the actual gap: `full_name` comes from Google's metadata and can be empty or a name the user doesn't want stored. Gating on the data (`full_name` empty) rather than the signup method handles both paths with one check, covers the edge case of an email user who's cleared their metadata name, and needs no change to register.tsx or the email-confirmation flow from Q2. This is the smallest change: one extra branch in the gate that's already doing this kind of redirect, reusing profile-setup.tsx exactly as built (it already writes `full_name` and routes to `/tour-voice` on submit).

**Spec for dev:**
- `src/app/_layout.tsx`, in the `ready` effect: change
  `else if (profile.data && !profile.data.onboarding_completed) router.replace('/tour-voice');`
  to check name first:
  `else if (profile.data && !profile.data.full_name) router.replace('/profile-setup');`
  `else if (profile.data && !profile.data.onboarding_completed) router.replace('/tour-voice');`
- No change to `src/app/(auth)/profile-setup.tsx` — it already updates `profiles.full_name` and does `router.replace('/tour-voice')` on success, which is exactly the next hop once the gate gets here.
- No change to `register.tsx` — keep the full name field; that's what lets most email sign-ups skip screen 32 entirely.
- Photo upload stays UI-only per the existing `ponytail` comment in profile-setup.tsx (no image picker dependency yet) — unchanged by this decision.

---

### Q8: App flow order (founder decision, 2026-09-28)

**Decision:** Splash → Language (01) → Tour (33→34→35) → Welcome (02) → Sign in (30) / Create account (31) → Your profile (32, only if full_name is empty) → Add vehicle (03→04→05) → Home.
**Why:** Founder's call. Show what the app does before asking for an account; add the car after sign-up.
**Spec for dev:** The tour is pre-auth and runs once per device (`settingsStore.tourSeen`, set by `endTour()` in src/components/TourSlide.tsx). `profiles.onboarding_completed` now means "first vehicle added" and is set by first-log. The gate in src/app/_layout.tsx: no language → /language; signed out → /tour-voice until the tour is seen, then /welcome; no name → /profile-setup; onboarding not completed → /add-vehicle.

---

## 2026-09-29 (Phase 3)

### Q9: "Needs review" threshold for an odometer reading (screen 20)

**Decision:** A new log is `needs_review` when its reading is below the vehicle's current odometer, or the jump from the previous reading exceeds **1,000 km/day** (`h` unit: **24 h/day**; `mi` treated like km). Days = calendar days since the previous reading, minimum 1. A reading equal to the current one is fine. A flagged *jump* does not raise `vehicles.current_odometer` until the user taps "Reading is correct" on 20; a flagged *low* reading never lowers it (existing `greatest`).

**Why:** Screen 20's own example (115,400 to 125,000 in 4 days = 9,600 km, 2,400/day) must trip it, and 1,000/day is already far beyond real driving (a 12 h drive is about 1,000 km). Without holding back a typo like 1,250,000, every part would flip to overdue and reminders would be wrong until someone noticed. 24 h/day is the physical ceiling for a running machine.

**Spec for dev:**
- Trigger (Phase 3 migration): compare against `vehicles.current_odometer` before the bump; previous-reading date = the vehicle's `odometer_updated_at` (see Q19). Skip the bump when flagged as a jump.
- Screen 20 "Reading is correct" = `update vehicles set current_odometer = <reading>`; status stays `needs_review` (the design note says confirming doesn't remove the flag). "Correct the reading" = correction form (Q19).
- Unit-aware constant in one place (`src/lib/parts.ts`): `MAX_PER_DAY = { km: 1000, mi: 1000, h: 24 }`.

---

### Q10: "Soon" vs overdue for part status (screen 06 / 09 / 11)

**Decision:** Per part, remaining = interval minus what has passed since the last log, in km (or h) and in days. **Overdue:** either remaining is <= 0. **Soon:** either remaining is <= **1,000 km** (`h`: **50 h**) or <= **30 days**. Otherwise `ok`. Parts with no interval at all (both null) and service types never logged don't appear in any parts list.

**Why:** The design's amber example (450 km or 12 days left) and red example (overdue by 800 km) are both consistent with this. 1,000 km is about 2 weeks of average driving and 30 days is a month, so the warning comes early enough to book a workshop. Never-logged parts have no baseline, so guessing would show fake urgency; screen 36 also only shows parts derived from an actual log.

**Spec for dev:**
- Sort: overdue first (largest overrun first), then soon (smallest remaining fraction first). Home "Today's priority" shows the top 3 of overdue+soon; when none, show the calm empty state from screen 07.
- Subtitle picks the dimension that is worse (or km when equal). Show both when soon and both known, like the design.

| State | AR | EN |
|---|---|---|
| Soon (both) | باقي {km} كم أو {d} يوماً | {km} km or {d} days left |
| Soon (km only) | باقي {km} كم | {km} km left |
| Soon (days only) | باقي {d} يوماً | {d} days left |
| Overdue (km) | متأخرة بـ {km} كم | Overdue by {km} km |
| Overdue (days) | متأخرة بـ {d} يوماً | Overdue by {d} days |
| Hours | replace كم / km with ساعة / h | |
| Title (soon) | موعد {part} يقترب | {part} is coming up |
| Title (overdue) | {part} تحتاج متابعة | {part} needs attention |

---

### Q11: History filter chips (screen 10)

**Decision:** Keep the design's 4 static chips: All / Oils / Brakes / Tires. Others show only under All.

| Chip (AR / EN) | `service_types.name_en` included |
|---|---|
| الكل / All | everything |
| زيوت / Oils | Oil Change, Oil Filter |
| فرامل / Brakes | Brake Inspection, Brake Pad Replacement |
| إطارات / Tires | Tire Rotation, Tire Replacement |

**Why:** Tires do exist in the seed (2 rows), so no schema change; these are the three groups that own the most-searched maintenance in the seed. Ad-hoc chips per category would add noise the design didn't ask for.

**Spec for dev:** Map by `name_en` in `history.tsx` (same technique as Q3). A chip with no rows shows a muted line: "لا سجلات في هذه الفئة" / "No records in this category" (no CTA; the bottom "Add record" button remains). Screen 39 stays for the truly empty vehicle only.

---

### Q12: Workshop-verified banner (18) and screen 10 row labels

**Decision:** No workshop feature, so replace "verified by a service center" with a banner based on `source` and `status`. Priority: `needs_review` > `corrected` > `source`. Same slot/shape as the design's green banner.

| State | Banner tone | AR title / body | EN title / body |
|---|---|---|---|
| manual | green | سجّلته بنفسك / أضفت هذا السجل يدوياً. | Logged by you / You added this record manually. |
| voice | green | سُجّل بالصوت / أنشأناه من كلامك وراجعته أنت. | Logged by voice / Created from what you said, reviewed by you. |
| corrected | blue | تم تصحيح هذا السجل / التصحيحات تظهر بجانب الأصل. | This record was corrected / Corrections appear next to the original. |
| needs_review | amber | قراءة تحتاج مراجعة / اضغط لمراجعة القراءة. | Reading needs review / Tap to review the reading. |

Tapping the amber banner opens 20. The blue "Original stays saved" box below stays as designed, always.

Screen 10 row: subtitle = `{reading} km · {cost} EGP` plus a suffix, in order: receipt attached if `photos` is non-empty, otherwise logged by you (manual) / logged by voice. The teal caption above a row (design: "verified by workshop") is used only for status: `needs_review` shows amber "تحتاج مراجعة" / "Needs review", `corrected` shows "تم التصحيح" / "Corrected"; verified rows show no caption.

| Suffix | AR | EN |
|---|---|---|
| Receipt | فاتورة مرفقة | Receipt attached |
| Manual | سجّلته بنفسك | Logged by you |
| Voice | سُجّل بالصوت | Logged by voice |

**Why:** Claiming "verified by a workshop" with no workshop data would be false; the honest, useful axis we actually have is how the record was created and whether it was flagged or corrected. Reuses the design's layouts, no new components.

---

### Q13: Home "View all" and bell before Phase 4

**Decision:** "View all" opens the current vehicle's detail (09) on the **Reminders** segment (the computed parts list, Q15). The bell opens the Reminders tab (placeholder until Phase 4), no badge. For guests both open the feature gate (Q17).

**Why:** "Today's priority" is a subset of exactly that list, so "all" of it lives on 09; the bell's natural target is the Reminders tab, and a placeholder there is honest and needs no work now.

**Spec for dev:** `router.push({ pathname: '/vehicles/[id]', params: { id: currentVehicleId, tab: 'reminders' } })`; bell `router.push('/reminders')`. Vehicle detail reads the optional `tab` param for its initial segment.

---

### Q14: Expense cards (Home "this month", 09 "year") before the expenses table exists

**Decision:** Home card = sum of `maintenance_logs.cost` for the **current vehicle in the current calendar month**; the 6 bars = last 6 calendar months oldest to newest, current month in lime and the rest light gray, height scaled to the max of the 6 (min height for zero months). Vehicle detail's "year" card = same sum for the current calendar year. Amount shows in the log currency (EGP shown as ج.م / EGP); no target on tap. Phase 4 swaps the source to `expenses`.

**Why:** Log cost is the only expense data that exists; it is also what the user just entered, so the number is explainable. Calendar month is easier to read than rolling 30 days and matches the label "this month".

**Spec for dev:** One query of `service_date, cost` for the vehicle for the last 6 months, reduce client-side. Zero total shows "0" (never hide the card). Labels: AR "مصاريف هذا الشهر" / "مصاريف السنة"; EN "This month's expenses" / "Year expenses".

---

### Q15: Vehicle detail (09) segments before Phase 4

**Decision:** Segments Overview / Log / Reminders. **Reminders** = the computed parts list for the vehicle (all parts with a state, sorted per Q10, each row tapping into part detail 11), with an empty line if none: "أضف سجلاً لتظهر مواعيد القطع" / "Add a record to see part schedules". **Log** = the same rows as history 10 (no chips, latest 10) plus the link "All records" (Q16). **Overview** = "Parts needing attention" (only overdue+soon).

**Why:** Keeps the third segment truthful and useful without inventing reminders records; Phase 4 replaces it with real reminders.

---

### Q16: Vehicle detail links

**Decision:** "Tire history" opens `history.tsx?vehicleId` with the **Tires** chip preselected (`?category=tires`). "All records" opens `history.tsx?vehicleId` with All.

**Why:** Part history (12) is per single service type, but tires span rotation and replacement; the chip view covers both with no new screen.

---

### Q17: Guest mode (anonymous account) gating

**Decision:** A guest can: complete add-vehicle onboarding (03-05), see home 36, and use the Home tab. Everything else opens the feature gate (37): the vehicles, capture (+), reminders and account tabs; the car row and reminder rows on 36; the bell. The gate's "Create account" goes to register (links the anonymous user, keeping data); "Keep browsing" dismisses back to home.

**Why:** 36's design shows a single car row and two reminder rows that each have a chevron but the guest's value is *seeing* the app; 37 is designed as the "save your data first" moment. Blocking capture is deliberate: guests are likelier to lose the device/session and their data, so writes after the first log are gated until there is an account, and it makes account creation the natural next step.

**Spec for dev:** Gate title reflects the tapped feature; the vehicle card appears only when triggered from the car row. Params: `feature-gate?feature=car|vehicles|capture|reminders|account&vehicleId`.

| Feature | AR title | EN title |
|---|---|---|
| car | {vehicle name} | {vehicle name} |
| vehicles | سياراتي | My vehicles |
| capture | إضافة سجل | Add a record |
| reminders | المواعيد | Reminders |
| account | حسابي | Account |

Body (all): AR "كل التفاصيل، في حسابك" + "أنشئ حساباً للاحتفاظ بتاريخ الصيانة ومتابعة القطع والمصاريف." / EN "All the details, in your account" + "Create an account to keep your maintenance history and track parts and expenses." Buttons: "أنشئ حسابي" / "Create my account", "أكمل التصفّح" / "Keep browsing". Guest home copy per 36 PNG (welcome note + "Create account" button, "Your car ahead", "Upcoming").

---

### Q18: Voice clarification (17) and speech fallback

**Decision:** Ask at most **one** clarification per log, only when the transcript has a number that isn't the odometer or cost and could be either a change interval or a product name (the design example: "موبيل 10 آلاف"). Mock rule: a second number between 1,000 and 50,000 (incl. "ألف/آلاف/k"), not followed by a currency word, and adjacent to a brand keyword (موبيل, mobil, كاسترول, castrol, شل, shell, توتال, total, ليكوي, liqui). Options: "Interval: {n} km" sets `interval_km`; "This is a product name" puts it in `description`; "Continue without interval" saves with the type default. If speech permission is denied or the recognizer is unavailable, `replace` to manual entry (16) with a note; a `no-speech` timeout stays on 14 with a "didn't catch that" line and an "Enter manually" link.

**Why:** The design's copy asks precisely about interval vs. product; asking about every number would make voice slower than typing. Falling back to manual keeps the user moving and never dead-ends.

| Element | AR | EN |
|---|---|---|
| Permission-denied note | لم نتمكن من استخدام الميكروفون. أدخل السجل يدوياً. | We couldn't use the microphone. Enter the record manually. |
| No speech | لم نسمعك جيداً، حاول مرة أخرى. | We didn't catch that. Try again. |
| Link | أدخل يدوياً | Enter manually |

Other clarify strings per the 17 PNG.

---

### Q19: Gaps the designs don't cover

**Decision / Spec for dev:**
1. **Correction form**: reuse manual entry (16) with `?logId`, prefilled; editable fields = title, service type, reading, cost, date, location/notes; `source`, photos and voice transcript are not editable. A required **Reason** field (min 3 chars) sits above the button, "Save correction" / "احفظ التصحيح". Only changed fields go into `correct_log`.
2. **Update odometer (25)**: one field. Uses `vehicles.odometer_unit` for the label (كيلومتر / km, ساعة / hour). Reading >= current: update `vehicles.current_odometer` directly (no log). Reading lower: the blue note becomes a required **Reason** field; on save also insert one log titled "تحديث العداد" / "Odometer update" (no service type, reason in description, `status='needs_review'`). A jump over the Q9 limit uses the Q9 rules.
3. **Add `vehicles.odometer_updated_at timestamptz not null default now()`** to the Phase 3 migration, set whenever `current_odometer` changes (trigger). Screen 06's "last reading, 3 days ago" and Q9's day count read it; `updated_at` moves on any edit, so it can't be used.
4. **Currency**: fixed EGP for now (column already defaults to it); no picker.
5. **Save success** from 15 goes to the vehicle's history (10) with a toast "تم حفظ السجل" / "Record saved"; from 25 back to Home.
6. **Single vehicle**: Home's vehicle switcher is a chevron that shows only when the user has 2+ vehicles.
7. **Log delete**: none (append-only history; corrections only).

---

### Q20: Needs-review rule, as built (refines Q9)

**Decision:** "Previous reading" = the latest reading on or before the log's date: an earlier log, or the vehicle odometer (screen 25 updates it without a log) if that was set later. A new log is flagged if it's below the highest earlier reading, or climbs faster than 1,000 km|mi/day (24 h/day) since that previous reading. A backdated log (e.g. last year's oil change) is only compared with what came before it, so it isn't flagged just for being below today's odometer.

**Why:** Q9's "below the current odometer" would flag every honest backdated entry, which is exactly what people do when they first add their history.

**Spec for dev:** Lives in the DB trigger `public.log_odometer` (migration `20260929084605_odometer_updated_at.sql`). Correcting a flagged/inflated reading via `correct_log` pulls the vehicle odometer back down when that log had set it.

---

## 2026-09-29 (Phase 4)

### Q21: Reminders tab (21/38) scope

**Decision:** Current vehicle only, the same current vehicle as Home. The header shows the vehicle name as a muted line under the "Reminders" title; with 2+ vehicles it has the same chevron switcher as Home (Q19.6), with 1 vehicle plain text.

**Why:** Parts, odometer and intervals are all per vehicle; a merged list would need a vehicle label on every row and the design has none. Reusing Home's state means the bell, "View all" and the tab always agree.

**Spec for dev:** Use the shared current-vehicle state/switcher from Home. No vehicles, or a vehicle with no computed parts (Q10): show 38 (CTA "سجّل أول صيانة" / "Log your first service" opens `/capture`).

---

### Q22: Segments "needs attention" vs "all dates"

**Decision:**
- **Needs attention** (default): parts with state overdue or soon that are not snoozed, sorted per Q10, preceded by the stale-odometer row (Q23) when it applies. If nothing qualifies, show the calm state "خطوتك القادمة واضحة" / "Your next step is clear" with the line "لا شيء يحتاج متابعة الآن" / "Nothing needs attention right now".
- **All dates**: every part that has a status (Q10), including ok and snoozed, sorted by next due date (earliest first, then by urgency; overdue first). Snoozed rows keep their state color and show the "Snoozed until" subtitle instead of the remaining text. No stale-odometer row here.

**Why:** "Needs attention" is the to-do; "all dates" is the full schedule the user can trust. Showing snoozed items only in the second list makes snooze feel reversible and never loses them.

| Element | AR | EN |
|---|---|---|
| Segments | يحتاج متابعة / كل المواعيد | Needs attention / All dates |
| Snoozed subtitle | مؤجّل حتى {date} | Snoozed until {date} |
| Calm title (design) | خطوتك القادمة واضحة | Your next step is clear |
| Calm body | لا شيء يحتاج متابعة الآن. | Nothing needs attention right now. |

---

### Q23: Stale-odometer row (21)

**Decision:** Show when `now - vehicles.odometer_updated_at >= 30 days` and the vehicle has at least one part with a status (otherwise there is nothing the reading would affect). It is the first row of "Needs attention". Tap opens `/update-odometer?vehicleId`. The design's "Tires:" prefix is generalised to the vehicle name.

**Why:** Every remaining-km figure is only as good as the last reading; 30 days is roughly one month of driving, and the design's 47 days example is over it. It is a nudge, not an alarm, so it uses the amber tone and never counts in Home's priority list.

| Element | AR | EN |
|---|---|---|
| Title | {vehicle}: حدّث العداد | {vehicle}: update the odometer |
| Subtitle | آخر قراءة منذ {n} يوماً | Last reading {n} days ago |

**Spec for dev:** Days = `differenceInCalendarDays(today, odometer_updated_at)`. Constant `STALE_ODOMETER_DAYS = 30` in `src/lib/parts.ts`. Saving on 25 resets it (Q19.3 trigger).

---

### Q24: Reminder detail (22) actions and copy

**Decision:**
- **"أنجزت الصيانة" / "I did the service"**: opens manual entry (16) with the service type prefilled (title = the type name, date = today, reading = current odometer). Saving creates a normal log, which resets the part. Nothing is written to `reminders` by this button itself. Cancelling leaves everything as is.
- **"أجّل التذكير أسبوعاً" / "Snooze a week"**: writes a `reminders` row (`status='dismissed'`, `due_date = today + 7`), goes back, and the part leaves "needs attention" until that date; it reappears if still soon/overdue. Snoozing again replaces the active snooze (max one per part). Overdue parts can be snoozed too. Toast: "تم التأجيل حتى {date}" / "Snoozed until {date}".
- If the part is `ok`, the action bar keeps only "I did the service" (snooze has nothing to hide).
- Metric card, rows and titles reuse Q10 wording; the row labels are those in the 22 PNG (last service, odometer then, interval, next date).

**Why:** The reminder is computed from logs, so the only honest way to "complete" it is to record the service. Snooze is a hide flag, not a new due date; the computed date stays true.

| Element | AR | EN |
|---|---|---|
| How it's calculated (title) | كيف حُسب الموعد؟ | How is the date calculated? |
| Body (km + months) | حسب القراءة الأخيرة {odo} {unit}، والجدول العام لهذه القطعة: كل {km} {unit} أو {m} شهراً، أيّهما أقرب. | Based on your latest reading of {odo} {unit} and the standard schedule for this part: every {km} {unit} or {m} months, whichever comes first. |
| Body (km only) | حسب القراءة الأخيرة {odo} {unit}، وفترة التغيير: كل {km} {unit}. | Based on your latest reading of {odo} {unit} and the interval: every {km} {unit}. |
| Body (months only) | حسب تاريخ آخر صيانة، وفترة التغيير: كل {m} شهراً. | Based on the last service date and the interval: every {m} months. |
| Buttons | أنجزت الصيانة / أجّل التذكير أسبوعاً | I did the service / Snooze a week |

`{unit}` = كم/km, ساعة/h per the vehicle's `odometer_unit`. "Standard schedule" is used when the interval comes from the service type default, "your schedule" (جدولك / your schedule) when the log set its own `interval_km`/`interval_months`.

---

### Q25: Row subtitle for ok parts (All dates)

**Decision:** Design's "within the recorded schedule" for ok parts, plus the next due date when known.

| State | AR | EN |
|---|---|---|
| ok | ضمن الجدول المسجّل · {date} | Within the recorded schedule · {date} |
| ok, no date (km only) | ضمن الجدول المسجّل · عند {odo} {unit} | Within the recorded schedule · at {odo} {unit} |
| soon/overdue | per Q10 | per Q10 |

**Why:** Confirms "nothing to do" while still telling the user when it will matter. Date preferred (it is what the row sorts by).

---

### Q26: Expense categories (24 chips) and the 23 breakdown

**Decision:** Add `'parts'` to the enum (DB migration). Chips on 24, in this order: Maintenance, Fuel, Spare parts, Insurance, Registration, Other. (The design shows 4; insurance and other must be reachable or the enum is dead, and registration and insurance are different money, so they get separate chips. `Choice` wraps to a second row.) `parking` is dropped from the UI but stays in the enum for old data. Default chip: Maintenance.

Breakdown rows on 23 (only rows with a non-zero total are shown, in this order):

| Row | AR | EN | Enum values |
|---|---|---|---|
| 1 | صيانة | Maintenance | maintenance |
| 2 | وقود | Fuel | fuel |
| 3 | تأمين وترخيص | Insurance & registration | insurance, registration |
| 4 | قطع غيار | Spare parts | parts |
| 5 | أخرى | Other | parking, other |

Chip labels: صيانة / Maintenance, وقود / Fuel, قطع غيار / Spare parts, تأمين / Insurance, ترخيص / Registration, أخرى / Other. Sorted-by-amount is not applied; fixed order keeps the list stable.

**Why:** Matches the design's four rows exactly while mapping every enum value; hiding zero rows avoids a wall of "0 ج.م". No Other row is shown unless used, so the design's look holds for typical data.

---

### Q27: Expenses (23) scope, year and bars

**Decision:** All the user's vehicles, current calendar year only, no year picker. Title "إجمالي مصاريف {year}" / "Total expenses {year}", subtitle "جنيه مصري · على {n} مركبات" / "EGP · on {n} vehicles" where n = the user's vehicle count (singular forms: "على مركبة واحدة" / "on 1 vehicle"). Bars = the last 6 calendar months ending with the current one, oldest first (design: 04..09 in September), labeled by two-digit month number, height scaled to the max (min height for zero months), current month in teal, others light gray. Bars may include months of last year in Jan to May; they are the recent trend, not the year total, and the labels make that clear.

**Why:** A year picker needs history that most users won't have yet; YAGNI until asked. Rolling 6 months matches Home's bars (Q14) and the design.

**Spec for dev:** One `expenses` query for `expense_date >= min(start of year, first day 5 months ago)` for the user's vehicles, reduce client-side. Empty (no expenses in the window, none this year): show 40 (CTA "أضف أول مصروف" / "Add your first expense" opens `/add-expense`). The "+" header button always opens 24.

---

### Q28: Expenses auto-created from logs, and 24's "linked log"

**Decision:** The optional field is a **reference** meaning "an extra cost for that log" (for example parts bought separately). The picker lists the current vehicle's latest 20 logs (title + date), whether or not they have a cost; it also has a "No link" option. Saving stores `expenses.log_id`. The log's own cost is already represented by its auto-created expense, so nothing is double counted: the linked expense is a *separate* amount by definition, and 23 sums both. Suggested default category when a log is linked: keep the user's choice, no auto change.

To keep automatic and manual rows apart, the migration adds `expenses.from_log boolean not null default false`. The insert trigger sets it `true`; the cost-update logic in `correct_log` (and any backfill) only touches rows with `from_log = true` for that `log_id`. Manual rows with `log_id` are never rewritten.

**Why:** Without this flag, a correction to a log's cost would overwrite the user's extra expense. Linking is context, not a second copy of the cost.

| Element | AR | EN |
|---|---|---|
| Field | مرتبط بسجل صيانة (اختياري) | Linked to a maintenance log (optional) |
| Picker title | اختر سجلاً | Choose a record |
| No link | بدون ربط | No link |
| Hint under field | يُضاف كتكلفة إضافية لهذا السجل. | Added as an extra cost for this record. |

---

### Q29: Which vehicle a new expense belongs to

**Decision:** The current vehicle (the same state as Home). It shows as a muted line under the header title on 24, the vehicle name (no picker). To use another vehicle, switch it on Home first. An optional `?vehicleId` param overrides the current one (used by nothing yet).

**Why:** Adds no field the design doesn't have, and expenses are almost always for the car the user is looking at. The visible name prevents the wrong-car surprise.

---

### Q30: Currency footnote on 23

**Decision:** Hide "لكل عملة إجمالي مستقل." / "Each currency has its own total." while every row is EGP (Q19.4). Show it again only if a currency picker ever exists. The "جنيه مصري · على N مركبات" line stays.

**Why:** A note about a situation that can't happen is noise.

---

### Q31: Guest gating for Phase 4 screens

**Decision:** Everything is gated. The reminders tab already opens the feature gate (Q17). Screens 22, 23, 24 and their entry points also gate: if `isAnonymous`, `replace` to `/feature-gate?feature=expenses` (reminder detail uses `reminders`). Add `expenses` to the gate features.

| Feature | AR title | EN title |
|---|---|---|
| expenses | المصاريف | Expenses |

Body and buttons as Q17.

**Why:** Guests reach nothing in Phase 4 through the UI, but deep links and notifications can; a guard costs one line per screen.

---

### Q32: How the user reaches Expenses (23) before Phase 5

**Decision:** Three entry points, all to `/account/expenses`: (1) an "Expenses" row on the Account tab placeholder (icon wallet, chevron; the rest of the placeholder is Phase 5), (2) the Home "this month" card, (3) the 09 vehicle detail "year" card. Both cards get a chevron/pressed state. Q14's card sources switch to `expenses` (all categories, still scoped to the current vehicle), while 23 is all vehicles; the card label stays per vehicle, so the totals differing is expected.

| Element | AR | EN |
|---|---|---|
| Account row | المصاريف | Expenses |

**Why:** The design nests 23 under Account, which doesn't exist until Phase 5; a single placeholder row plus the two natural tap targets keeps it reachable and needs no navigation rework later.



## 2026-10-01 (Phase 5)

Founder rules in force: theme (light/dark) is the user's choice in Account settings (default light); notifications are on-device (local scheduled) in this phase. Designs checked: AR light PNGs of 26, 27, 28, 41-48 (and the EN metadata strings).

### Q33: Account (26): theme switch, sign out, delete account, privacy

**Decision:** Keep 26 exactly as designed (name header, Language + Currency cards, rows Expenses / Notifications / Export / Share, footer). Add after "Share Vehicle History":
1. **Dark mode** row: same row style, icon `Moon`, **trailing `Toggle`** instead of a chevron; flipping it applies instantly (`settingsStore.theme` light/dark). No sheet, no "system" option (founder rule).
2. **Sign out** row: icon `LogOut`, no chevron, no subtitle. Tap opens a native `Alert` (below). On confirm: cancel all scheduled notifications, `supabase.auth.signOut()`, reset `currentVehicleId`, clear the query cache + persisted cache, then the root gate sends the user to `/welcome`.
3. **Delete account**: a second small **danger text link** under the footer line (same style as "Delete vehicle data"; the design's footer keeps its two items, this one sits on its own line below, start-aligned). Opens `/delete-account` (Q34).
4. **Privacy** (footer): opens `process.env.EXPO_PUBLIC_PRIVACY_URL` with `expo-web-browser`. If that variable is unset, render only "Bestim 1.0" (no dead link). The founder must supply the URL before store submission (Phase 6).
5. Name header: avatar + `profiles.full_name` + the subtitle from the design; not tappable (no profile editing this phase).
6. Rows' subtitles come from the PNG: Expenses "Review your total expenses", Notifications "Choose what suits you", Export "PDF, CSV or JSON", Share "Move the history to the new owner".

**Why:** The two rows with a toggle/no chevron read clearly as "settings" vs "navigation", and a toggle is the least code for a two-state choice. Sign-out is frequent and harmless so it's a row; account deletion is rare and destructive so it is a quiet link, matching how the designer treated "delete vehicle data".

| Element | AR | EN |
|---|---|---|
| Dark mode title / subtitle | الوضع الداكن / مريح للعين في الليل | Dark mode / Easier on the eyes at night |
| Sign out | تسجيل الخروج | Sign out |
| Sign-out alert title / body | تسجيل الخروج؟ / ستحتاج إلى تسجيل الدخول مرة أخرى. | Sign out? / You'll need to sign in again. |
| Alert buttons | إلغاء / تسجيل الخروج | Cancel / Sign out |
| Delete account link | حذف حسابي | Delete my account |

---

### Q34: Delete account flow

**Decision:** New root route `delete-account.tsx` that **reuses the 46 layout** (header "Delete account", red trash circle, title, body, a secondary "Export first" button, the lime "Keep my account" and the red "Delete permanently"). "Export first" opens `/account/export` (Q42). "Keep my account" goes back. "Delete permanently": best-effort remove the user's receipt photos from storage (list the `{userId}/` folder), call `delete_my_account()`, then sign out locally (clear stores and caches, cancel notifications). The gate lands on `/welcome` and a toast "Your account was deleted" shows there. On failure: stay on the screen with an inline error and a retry (the button).

**Why:** Account deletion is an App Store requirement and must be reachable in-app; the second red button on 46 is already the "are you sure" step, so no typed confirmation.

| Element | AR | EN |
|---|---|---|
| Header | حذف الحساب | Delete account |
| Title | حذف حسابك نهائياً؟ | Delete your account permanently? |
| Body | ستُحذف حسابك وكل سياراتك وسجلاتها ومواعيدها ومصاريفها. لن تتمكن من استرجاعها بعد الحذف. | Your account and all your vehicles, records, reminders and expenses will be deleted. You won't be able to get them back. |
| Buttons | صدّر السجل أولاً / احتفظ بحسابي / حذف نهائي | Export first / Keep my account / Delete permanently |
| Toast on welcome | تم حذف حسابك | Your account was deleted |
| Error | تعذّر حذف الحساب. حاول مرة أخرى. | We couldn't delete your account. Try again. |

---

### Q35: Language and currency cards on 26

**Decision:**
- **Language** card is tappable and switches AR↔EN (two languages, no list). It opens a native `Alert` (below). On confirm: save to `settingsStore.language` and (best effort) `profiles.language`, set `I18nManager.forceRTL(lang === 'ar')`, then reload the app (`expo-updates` `reloadAsync()`; `DevSettings.reload()` in dev). The reload lands on the Account tab. The card shows the current language name as in the design ("العربية" / "Arabic"); when tapped there is no chevron.
- **Currency** card: **read-only EGP** ("جنيه مصري" / "EGP"), not tappable, no chevron. (Q19.4 stands; the `profiles.currency` column is untouched.)

**Why:** The reload is unavoidable for the RTL flip, so tell the user in the dialog and make it cheap to cancel. Currency has one value in every list and in the DB, so editing would be a control with nothing to choose.

| Element | AR | EN |
|---|---|---|
| Alert title | التبديل إلى الإنجليزية؟ | Switch to Arabic? |
| Alert body | سيُعاد تشغيل التطبيق لتطبيق اللغة. | Bestim will restart to apply the language. |
| Alert buttons | إلغاء / تبديل | Cancel / Switch |

(The title names the target language: in AR UI "التبديل إلى الإنجليزية؟", in EN UI "Switch to Arabic?".)

---

### Q36: "Delete vehicle data" (26 footer) and 46

**Decision:** Targets the **current vehicle** (Home's state); no picker. 46 shows the vehicle name as a muted line under its title (same pattern as Q29) so the target is never ambiguous; with 2+ vehicles the user switches vehicle on Home first. Hide the link if the user has no vehicles. Route `delete-vehicle.tsx?vehicleId`. Buttons: "Export first" opens `/account/export` (Q42); "Keep vehicle" goes back; "Delete permanently": remove the vehicle's receipt photos from storage, delete the `vehicles` row (cascades logs, reminders, expenses, shares), invalidate all queries. Then: set `currentVehicleId` to the user's most recently created remaining vehicle and `replace('/')` with a toast "Vehicle deleted". **If it was the only vehicle**: `currentVehicleId = null`, `replace('/')`; Home's existing no-vehicle empty state (the `home.empty.*` block, "add vehicle") shows. `profiles.onboarding_completed` stays true (do not replay onboarding). Also cancel/resync notifications.

**Why:** A user with 0 vehicles is a valid state Home already handles; replaying onboarding would feel like a reset, and keeps the gate simple.

| Element | AR | EN |
|---|---|---|
| Title (design) | حذف السيارة من حسابك؟ | Delete vehicle from your account? |
| Muted line | {vehicle name} | {vehicle name} |
| Toast | تم حذف السيارة | Vehicle deleted |

---

### Q37: Notification toggles to on-device behaviour (28)

**Decision:** `syncReminders` (`src/lib/notifications.ts`) cancels everything and reschedules for the **current vehicle** only (ponytail: all vehicles + km-based timing need server push, Phase 6). It runs on app open/foreground, after a log save, odometer update, snooze, pref change, and vehicle switch. Nothing is scheduled for guests, when OS permission isn't granted, or after sign out. All fire times are 09:00 local unless stated, then pass through quiet hours (Q38). iOS keeps 64 pending notifications: schedule the 60 soonest.

Each notification has a deterministic id `{kind}:{partId}:{target}` (target = due date or km goal). The first computed fire time is stored in `settingsStore.notifyFire` and reused, and a time already in the past is **not** rescheduled, so each state change fires **once** and never repeats daily (the 28 footnote). New log = new target = new notification. Prune stored keys that no longer exist.

| Toggle | Fires | Notes |
|---|---|---|
| Due soon (اقتراب موعد الصيانة) | Date-based part: **3 days before** the due date at 09:00 (`DUE_SOON_DAYS = 3`, matches `reminders.notify_before_days`). If that moment has already passed while the part is "soon" (Q10) and no key exists: next 09:00. Km-based part: when, at app open, remaining is <= 1,000 km (50 h) and no key exists: **next 09:00** (an alert while the app is open is pointless). | Skips snoozed parts (Q24) until the snooze date. |
| Overdue (صيانة متأخرة) | Date-based: the day **after** the due date, 09:00. Km-based: at app open when remaining <= 0 and no key exists: next 09:00. | Once per target. |
| Odometer (تحديث العداد) | One notification at `odometer_updated_at + 14 days`, 09:00 (if already past: next 09:00), only when the vehicle has at least one part (Q23). Re-planned on every open/odometer update, so effectively "every two weeks of silence". | Id `odometer:{vehicleId}`. |
| Weekly summary (ملخّص أسبوعي) | **Friday 09:00, repeating weekly** (calendar trigger, weekday 6). Default **off**. | Static text (no counts that go stale). |

Tap behaviour: part notifications open `/reminder` for that part; odometer opens `/update-odometer`; weekly opens Home.

| Notification | AR title | AR body | EN title | EN body |
|---|---|---|---|---|
| Due soon | موعد {part} يقترب | موعدها {date}. احجز قبل فوات الوقت. (km: باقي {km} كم) | {part} is coming up | Due {date}. Book in time. (km: {km} km left) |
| Overdue | {part} تحتاج متابعة | تجاوزت موعدها. سجّل الصيانة بعد إجرائها. | {part} needs attention | It's past its date. Log the service once it's done. |
| Odometer | حدّث العداد | {vehicle}: آخر قراءة منذ {n} يوماً. | Update your odometer | {vehicle}: last reading {n} days ago. |
| Weekly | ملخّصك الأسبوعي | تعرّف على مواعيد {vehicle} القادمة. | Your weekly summary | See what's coming up for {vehicle}. |

(`{part}` and the km units follow Q10; the titles for soon/overdue are the Q10 titles.)

**Why:** The Reminders tab computes everything from logs, so scheduling from the same data keeps the app and the phone consistent; the stored-key rule is what delivers "no daily repeat".

---

### Q38: Quiet hours (28), editable in this phase

**Decision:** Editable, with **presets, not steppers**. Tapping the "Quiet hours" card expands an inline list of 4 radio options: "10 PM to 8 AM" (default), "11 PM to 10 AM", "12 AM to 12 PM", "Off". The card shows the current choice. Stored as `quiet_from`/`quiet_to` (hours, 0-24; both `null` = off) in `profiles.notification_prefs`. Rule: a planned fire time inside `[from, to)` moves to `to` of that morning (a 09:00 notification is pushed to 10:00 under "11 PM to 10 AM"); a time at exactly `to` is allowed. Weekly Friday notification applies the same shift. The "Save my preferences" button writes the JSON, shows a toast "Preferences saved" and calls `syncReminders`; no dirty tracking. If the OS permission isn't granted, show a banner on top of 28 (below) with an action that requests the permission (undetermined) or opens iOS Settings (denied).

**Why:** Four fixed choices are the least UI, can't produce an invalid range, and still make the setting real. The default window never touches the 09:00 times, which is expected.

| Element | AR | EN |
|---|---|---|
| Options | 10 مساءً إلى 8 صباحاً / 11 مساءً إلى 10 صباحاً / 12 صباحاً إلى 12 ظهراً / بدون ساعات هدوء | 10 PM to 8 AM / 11 PM to 10 AM / 12 AM to 12 PM / No quiet hours |
| Toast | تم حفظ التفضيلات | Preferences saved |
| Banner | التنبيهات متوقفة لـ Bestim على هذا الجهاز. | Notifications are off for Bestim on this device. |
| Banner action | فعّل التنبيهات | Turn on notifications |

---

### Q39: Notification permission (45)

**Decision:** Shown **once**, immediately after the **first log the user ever saves**, before the success screen 43, and only if `!settingsStore.notifyAsked`, the user isn't a guest and the OS permission is undetermined. Entry points that count: onboarding first log (05) with a service chosen, manual entry, voice review. It does not appear after "Log it later" (the 44 case) or for guests. Flow: set `notifyAsked = true` the moment 45 shows; "Turn on notifications" calls `requestPermissionsAsync()`, then continues to 43 whatever the answer; "Later" continues to 43 without asking the OS. **Later never re-prompts automatically**; the user's way back is the banner on 28 (Q38). If a guest registers later, their next log shows 45 (flag still false). After permission is granted, run `syncReminders`.

**Why:** The first log is when "a reminder for your next service" is concrete, which is the best moment to ask. One automatic ask avoids nagging, and iOS only allows the system dialog once anyway.

| Element | AR | EN |
|---|---|---|
| Strings | per 45 PNG (title "دعنا نذكّرك في وقتها", buttons "فعّل التنبيهات" / "لاحقاً") | "Let us remind you on time", "Turn on notifications" / "Later" |

---

### Q40: Log saved (43)

**Decision:** Route `success.tsx?kind=log&vehicleId&logId`; replaces the toast-to-history hop of Q19.5 for saves from 15 (and from onboarding's 05 when a log was chosen). The odometer-only save from 25 keeps going to Home with a toast. Buttons: **"To Home"** = `dismissAll` then `replace('/')`; **"Add another record"** = `replace('/capture')` (the same capture chooser the + opens). Back gesture is disabled (go to Home).
- Title uses the first name: "Great step, {name}!" (no name: "Great step!"); body "We saved the record and updated your next maintenance date."
- **"Your next date" row** (shown only if the log's service type has an interval, from the log's `interval_km`/`interval_months`, else the type defaults): subtitle "At {odometer+interval_km} {unit} or after {interval_months} months"; km only: "At {n} {unit}"; months only: "On {date}" (service date + months). Tap opens `/reminder` for that part. No interval: hide the row and use the body "We saved the record."
- Log with `status = needs_review` (Q20): body becomes "We saved the record. The reading looks unusual, so it's marked for review."
- Saved offline (Q45): hide the row; body "Saved on this device. We'll sync it when you're back online."

| Element | AR | EN |
|---|---|---|
| Title | خطوة رائعة، {name}! / خطوة رائعة! | Great step, {name}! / Great step! |
| Body | حفظنا السجل، وحدّثنا موعد الصيانة القادم. / حفظنا السجل. | We saved the record and updated your next maintenance date. / We saved the record. |
| Review body | حفظنا السجل. القراءة تبدو غير معتادة، لذا وُضع عليه علامة للمراجعة. | We saved the record. The reading looks unusual, so it's marked for review. |
| Row title | موعدك القادم | Your next date |
| Row subtitle | عند {n} كم أو بعد {m} شهراً / عند {n} كم / في {date} | At {n} km or after {m} months / At {n} km / On {date} |
| Offline body | حُفظ على جهازك. سنزامنه عند عودة الإنترنت. | Saved on this device. We'll sync it when you're back online. |
| Buttons | إلى الرئيسية / أضف سجلاً آخر | To Home / Add another record |

---

### Q41: Vehicle added (44)

**Decision:** Route `success.tsx?kind=vehicle&vehicleId`. Shown after add-vehicle (05 finish) **only when no log was saved** ("Log it later" or nothing chosen); when a log was saved the user gets 43 (after 45 if due) instead. Applies to both the first vehicle and extra vehicles (`mode=extra`). The new vehicle is already the current one. Buttons: **"Log my first service"** = `replace('/capture')`; **"To Home"** = `replace('/')` (for an extra vehicle `dismissAll` then Home tab). For a **guest** (Q17: capture is gated) hide the primary button and show only "To Home" as the primary-styled button. The "log by voice" path (05's "Log it by voice") skips 44 and goes straight to voice capture as today.

**Why:** 44's own body says "next step: log your last service", which is wrong after a log was just saved.

| Element | AR | EN |
|---|---|---|
| Title / body | per 44 PNG ("سيارتك أصبحت معنا") | Your vehicle is with us / Next step? Log your last service and we'll arrange its reminders. |
| Buttons | أسجّل أول صيانة / إلى الرئيسية | Log my first service / To Home |

---

### Q42: Export (27)

**Decision:**
- **Scope:** the current vehicle only (name as a muted line under the title when the user has 2+ vehicles; no picker). Format segments PDF (default) / CSV / JSON. With 0 logs the button is disabled with a muted note "No records to export yet."
- **Toggles** (defaults as in the PNG: costs on, receipts on, plate off, notes off; "Maintenance logs" on and locked):

| Toggle | Included when on | Excluded when off |
|---|---|---|
| Maintenance logs (always) | date, service title, odometer + unit, status needs_review as "Unverified" | n/a |
| Costs | `cost` + `currency` per log, total row (PDF), `total_cost` (JSON) | cost/currency columns and totals |
| Receipts & workshop names | `location` (workshop) and a "Receipt attached" yes/no flag (from `photos`) | both columns. Images are never exported this phase |
| Plate & VIN | vehicle `plate_number`, `vin` in the vehicle header | both |
| My notes | log `description` | the column. `voice_transcript` and correction reasons are **never** exported |

- **Excluded-items line (the 27 footnote):** `N` = the number of data points actually withheld = for each OFF toggle, the count of logs that have a value in the withheld fields (cost, location or photo, description) plus 1 each for plate and VIN when set. If N = 0 the line is omitted. Text: AR "استبعد المالك {N} عنصراً دون عرض محتواها." / EN "The owner excluded {N} items (their content isn't shown)." In PDF: footer line; in CSV: a last row `excluded_items,{N}`; in JSON: top-level `"excluded_items": N`.
- **File name:** `Bestim_{make}_{model}_{YYYY-MM-DD}.{pdf|csv|json}`, spaces to `_`, keep Unicode letters/digits, strip everything else.
- **Language:** the app language for PDF and CSV headers/labels; JSON keys are fixed English. CSV is UTF-8 **with BOM** (Excel and Arabic). Numbers in Western digits, dates ISO `YYYY-MM-DD` in CSV/JSON, localized short date in PDF.
- **PDF layout** (HTML via `expo-print`, `dir=rtl` in AR, system font): title "Bestim · Maintenance log"; vehicle block (name, year, current odometer + unit, optional plate/VIN, generated date); table, newest first: Date | Service | Odometer | [Cost] | [Workshop] | [Receipt] | [Notes]; total row if costs on; excluded-items line; footer "Generated by Bestim".
- "Prepare the file" builds the file, then opens the share sheet (`expo-sharing`). Progress state on the button; error toast on failure.

| Element | AR | EN |
|---|---|---|
| PDF title | Bestim · سجل الصيانة | Bestim · Maintenance log |
| Columns | التاريخ / الخدمة / العداد / التكلفة / الورشة / الفاتورة / ملاحظات | Date / Service / Odometer / Cost / Workshop / Receipt / Notes |
| Receipt flag | مرفق / لا | Attached / No |
| Total / Unverified | الإجمالي / غير موثّق | Total / Unverified |
| Empty note | لا توجد سجلات للتصدير بعد. | No records to export yet. |
| Footer | أُنشئ بواسطة Bestim | Generated by Bestim |

**Why:** Costs, workshops and notes are what a seller may not want to show; plate/VIN identify the car. The recipient seeing "N withheld" is what makes the file trustworthy without leaking content.

---

### Q43: Share vehicle history (41)

**Decision:**
- **Segments** "QR code" / "Share link" only choose the first view of the result; both encode the same `bestim://receive?token={share_token}`.
- **Vehicle picker:** the card defaults to the current vehicle; tapping opens a simple list modal when the user has 2+ vehicles (chevron hidden with 1). Subtitle "{n} maintenance records · {m} reminders" (m = computed parts, Q10).
- **"Prepare share"** inserts a `vehicle_shares` row (`includes_expenses = false`, 7-day expiry); if an unexpired pending share already exists for that vehicle it is reused. Disabled with a note when the vehicle has 0 logs.
- **After creating**, the form stays; the card region below the picker shows: QR segment = the QR (white card, ~220 pt) + "Valid for 7 days"; link segment = the link text (selectable) + a "Copy link" text button. The lime button becomes **"Share link"** and opens the system share sheet with the message below (works for QR users too).
- **Cancel/revoke:** not in this phase; the share lapses after 7 days (and becomes unusable once accepted).
- **Receiver without the app / custom scheme:** `bestim://` links often aren't tappable in chat apps; until universal links (Phase 6), 41 has a small text link "Received a link?" that opens `/receive` without a token (a paste field, Q44).

| Element | AR | EN |
|---|---|---|
| Segments | رمز QR / رابط مشاركة | QR code / Share link |
| Validity | صالح لمدة 7 أيام. | Valid for 7 days. |
| Buttons | جهّز المشاركة / شارك الرابط / نسخ الرابط | Prepare share / Share link / Copy link |
| Share message | شاركتُ معك تاريخ صيانة {vehicle} على Bestim: {link} | I shared the maintenance history of {vehicle} on Bestim: {link} |
| Copied toast | تم نسخ الرابط | Link copied |
| Empty note | أضف سجلاً واحداً على الأقل للمشاركة. | Add at least one record to share. |
| Paste link | وصلك رابط؟ | Received a link? |

---

### Q44: Receive vehicle history (42)

**Decision:**
- **Accept ("Accept the history")** calls `accept_share(token)`: creates a **new vehicle** in the receiver's account with copies of: make, model, year, color, nickname, vehicle type, odometer + unit, and all logs (title, description, service type, odometer, cost, currency, date, location, status, intervals). **Not copied:** plate, VIN, photo, receipt photos, voice transcripts, correction history, expenses (shares have `includes_expenses = false`). The vehicle is primary only if the receiver has none. The owner keeps theirs; the share becomes `accepted`. **No per-log "received" marker** (kept simple). After accept: set it as the current vehicle, invalidate queries, `replace('/')` with toast "Added to your vehicles".
- **Decline:** no server call; `replace('/')` (the share stays valid until expiry). If the receiver has no account state to return to, the root gate decides.
- **Signed-out receiver:** the deep link stores `settingsStore.pendingShareToken`; the gate runs sign-in/onboarding as usual and then opens `/receive?token=` instead of Home. **Guest receiver:** `feature-gate?feature=receive` (Q47); "Create my account" links the account and the pending token is kept.
- **No token** (opened from the paste link): a text field + "Continue", which extracts the `token` query value from the pasted link.
- **Invalid, expired, already used, or your own share:** replace the content with the 48-style state: icon `CloudOff`-like muted circle, title, body, and one button "To Home". Network failure (not a bad token): normal 48 with retry (Q46).
- Header, card and layout per the 42 PNG; "Shared by" shows the sharer's profile name ("A Bestim user" when empty). Buttons "Accept the history" / "Decline".

| Element | AR | EN |
|---|---|---|
| Accept / Decline | أقبل السجل / رفض | Accept the history / Decline |
| Toast | أُضيفت إلى سياراتك | Added to your vehicles |
| Invalid title / body | هذا الرابط غير صالح | This link isn't valid |
| | قد يكون انتهت صلاحيته أو استُخدم من قبل. اطلب من المرسل مشاركة جديدة. | It may have expired or been used already. Ask the sender to share again. |
| Own share | هذه مشاركتك. افتح الرابط على هاتف الشخص الآخر. | This is your own share. Open the link on the other person's phone. |
| Sharer fallback | مستخدم Bestim | A Bestim user |
| Paste field label / button | الصق رابط المشاركة / متابعة | Paste the share link / Continue |
| Guest gate title | استلام سجل سيارة | Receive vehicle history |

---

### Q45: Offline (47) and writing offline

**Decision:**
- **When:** Home shows the 47 variant when `onlineManager` says offline (netinfo) **and** cached data exists. It replaces the priority section with: the blue banner, the vehicle row with subtitle "Last data saved on this device", the dark card "Last saved reading" (cached odometer + unit + "check your connection to update schedules"), the lime button and the voice caption. Back online, Home returns to normal automatically. Offline with no cache: 48 (Q46).
- **"Write a new record"** goes to **manual entry (16)** directly, not the capture chooser. The mutation is queued (persisted); the UI shows 43's offline body (Q40). On reconnect the queue flushes, queries refetch, toast "Synced".
- **Pending state in history (10):** an optimistic row in the logs cache flagged `pending`, with a muted "Waiting to sync" tag in place of the status label; it is replaced on sync.
- **Voice offline:** the + capture chooser keeps the voice option visible but disabled with the caption "Voice recording needs a connection."; manual stays enabled.
- **Not available offline** (kept simple): receipt photos (attach control disabled with "Photos need a connection."), corrections, odometer update, expenses, export prep of uncached data, share, account actions. Their save buttons show a toast "You're offline. Try again when you're connected." Read-only screens render from the persisted cache.

| Element | AR | EN |
|---|---|---|
| Banner | أنت غير متصل الآن / يمكنك كتابة سجل جديد. سنزامنه عند عودة الإنترنت. | You're offline now / You can write a new record. We'll sync it when you're back online. |
| Vehicle row subtitle | آخر بيانات محفوظة على الجهاز | Last data saved on this device |
| Card label | آخر قراءة محفوظة | Last saved reading |
| Card footnote | {unit} · راجع الاتصال لتحديث المواعيد | {unit} · check your connection to update schedules |
| Button / caption | اكتب سجلاً جديداً / التسجيل الصوتي يحتاج إلى اتصال. | Write a new record / Voice recording needs a connection. |
| Pending tag | بانتظار المزامنة | Waiting to sync |
| Synced toast | تمت المزامنة | Synced |
| Photos note | الصور تحتاج إلى اتصال. | Photos need a connection. |
| Offline toast | أنت غير متصل. حاول مرة أخرى عند عودة الاتصال. | You're offline. Try again when you're connected. |

---

### Q46: Data load error (48)

**Decision:** `ErrorState` replaces a screen's content when its **main query fails and there is no cached data** for it: Home, vehicles list, vehicle detail (09), history (10), reminders (21), expenses (23), receive (42). A failure with cached data shows the cached data silently (no banner). Forms and write actions never use it (they use an inline error/toast). **"Try again"** refetches the failed queries (spinner on the button). **"View what's saved on this device"** is shown only when the persisted cache holds the user's vehicles: it sets an in-memory `showSaved` flag and `replace('/')`, where Home renders the 47 variant from cache (cleared on the next successful fetch or app restart); otherwise the button is hidden.

| Element | AR | EN |
|---|---|---|
| Strings | per 48 PNG ("نحاول مرة أخرى؟", "حاول مرة أخرى", "عرض المحفوظ على الجهاز") | Shall we try again? / We couldn't load your data right now. Your saved records are still there. / Try again / View what's saved on this device |

---

### Q47: Guests and the Phase 5 screens

**Decision:** Reachable by a guest: 43 and 44 (they finish onboarding, Q17), 47 and 48 (Home). Never shown to a guest: 45 (Q39). Gated (`isAnonymous` → `replace` to `feature-gate`, as Q31, one line per screen, because deep links bypass the tab gate): 26 (already via the account tab), 27, 28, 41, 46, delete-account (all `feature=account`), and 42 (`feature=receive`). Add `receive` to the gate features. No notifications are scheduled for guests.

| Feature | AR title | EN title |
|---|---|---|
| receive | استلام سجل سيارة | Receive vehicle history |

Body and buttons as Q17.

---

### Q48: Other gaps the devs will hit

**Decision / Spec for dev:**
1. **Account name header** with an empty `full_name`: show the localized "My account" / "حسابي" in its place.
2. **Theme and language are device-level** (`settingsStore`), kept across sign-out; auth and onboarding stay light (existing rule). The language alert/reload keeps the user on Account.
3. **Sign out / delete account** also reset `notifyFire`, `pendingShareToken`, `currentVehicleId`; keep `notifyAsked`, `tourSeen`, `language`, `theme`.
4. **Snoozing a part** (Q24) cancels its notifications and re-plans at the snooze date; "I did the service" gets new keys through the new log.
5. **Notification permission revoked in iOS Settings:** `syncReminders` checks the permission on each run and does nothing; 28 shows the Q38 banner.
6. **Tapping a notification for a part that no longer exists** (vehicle deleted, log corrected): open Home.
7. **Export and 46/Delete-account "Export first"** use the current vehicle; on return the user lands back on the confirmation screen (plain `push`).
8. **Toast strings** all go through the existing toast helper; none stay on screen over the success screens.
9. **Privacy URL and store listing details** are pending from the founder (Phase 6 item); the code reads `EXPO_PUBLIC_PRIVACY_URL` only.

---

### Q49: Phase 5 as built (refines Q37, Q44)

**Decision:**
- **Notifications cover all the user's vehicles**, not only the current one (Q37 said current only). The scheduler loads every vehicle's logs itself, so there's no reason to drop the second car's reminders. Fire-once memory lives in AsyncStorage (`notifySent`), not `settingsStore`.
- **A received share keeps the correction trail and each log's status** (Q44 said corrections aren't copied). Screen 19's footnote says corrections show when a vehicle's history is shared, and that is the point of a trustworthy history. Plate, VIN, voice transcripts and receipt photos are not copied. Costs and other expenses are copied only when the share has `includes_expenses` (default off; there's no toggle on 41 in this phase).

**Spec for dev:** `src/lib/reminderPlan.ts` (pure rules + check), `src/lib/notifications.ts` (scheduling), `accept_share` in `supabase/migrations/20261001100000_share_privacy.sql`.

---

### Q50: Dark theme is our own design (founder, 2026-10-01)

**Decision:** Ignore the Figma dark screens. They invert the hero, the tab bar and the dark cards to white, which the founder rejected ("looks horrible"). Our dark theme keeps dark surfaces dark in three depth steps: page `paper` #0E1411, cards `white` #171F1B, brand panels `panel` #212E27 (hero, tab bar, dark cards, dark button). Text is light (`ink` #F2F5F3, `muted` #93A39A), lime stays the accent, teal is brightened (#3ECFC0), and the tinted badges/notes use deep tints.

**Spec for dev:** `src/lib/palette.js`. New tokens `panel` / `onpanel` (same role in both themes). Use `bg-panel` + `text-onpanel` for any dark brand surface; never `bg-ink` for a surface (ink is the text color and flips). `useLightStatusBar()` restores the theme's status-bar style on blur.

---

### Q51: Bestim Connect landing page (Shady, 2026-10-02)

**Decision:**
- **Audience:** companies with many vehicles first (shipping, factories, distribution, equipment, rental, field service), plus one section for workshops.
- **Pitch:** written as a live product, not "coming soon". The dashboard is not built yet, so its pictures are drawn in code and a company that books a demo is onboarded by hand until it exists.
- **Main action:** "Book a demo": a short form saved in `connect_leads` (visitors can only add a row) and a WhatsApp button that appears once a business number is set.
- **Look:** dark hero and navbar, light body, teal and dark blocks; mix of the four Dribbble references Shady shared, in Bestim's ink / lime / teal.
- **Kept from the consumer site:** no prices or plans, no invented testimonials / customer logos / usage numbers. New: no GPS or live-tracking claims.
- **Tech:** the future dashboard lives in the same Next.js site as the landing page (`/app`), same Supabase project and auth.

**Spec for dev:** `bestim-connect/README.md`, `bestim-connect/src/dictionaries/`, `supabase/migrations/20261002090000_connect_leads.sql`.

---

### Q52: Vehicle types with pictures (Shady, 2026-10-02)

**Decision:** The add-vehicle step shows a sideways row of picture cards instead of the 4-button switch. Types: sedan, hatchback, SUV, coupe, sports, convertible, pickup, van, motorcycle (scooter picture), equipment (gear icon until artwork exists). Vehicles saved earlier as `car` keep working and show the sedan picture.

**Spec for dev:** pictures in `assets/images/vehicles/` (resized from the 6000px originals in `../Car Types/`), map in `src/lib/vehicleArt.ts`, list in `src/stores/vehicleDraft.ts`, DB rule in `supabase/migrations/20261002100000_vehicle_body_types.sql`. The row is a `FlatList`: a plain horizontal `ScrollView` opens at the far end in Arabic.

---

### Q53: Update-odometer ruler and voice (Shady, 2026-10-02)

**Decision:** Screen 25 gets a ruler under the big number (drag with momentum; 1,000 km per labelled step, reading rounded to 10 km; 100 h steps for hours), the number is still typeable (tapping it starts a fresh number), a "+X km since last update" pill, and a "say it" microphone with an ع / EN switch. Brand lime on the dark panel, not the orange of the reference. The ruler reads left to right in Arabic too, numbers grow to the right (founder, 2026-10-02; `inverted` on the list undoes the RTL mirroring). Saving rules are unchanged (a lower reading still needs a reason and is flagged).

**Spec for dev:** `src/components/OdometerRuler.tsx`, `src/app/update-odometer.tsx`, `parseReading()` in `src/lib/voice.ts` (digits only; spelled-out numbers wait for the partner's function). Voice needs a real phone build. The ruler is not used on onboarding screen 04 (it starts at 0, typing is faster).

---

### Q54: Home refresh (Shady, 2026-10-02)

**Decision:** The hero shows the vehicle's picture, large and centered, between the vehicle name and the odometer card (nothing for equipment). Priority rows are the standard white `Item` cards with a pink (overdue) or amber (soon) badge. (The lime "Log what you did" button was removed the same day: the + in the nav bar already does it, see Q57.) The expenses card gets an icon badge. Guest, empty and offline homes are unchanged.

**Spec for dev:** `src/app/(tabs)/index.tsx` (`Today`).

---

### Q55: No system pop-ups, use a bottom sheet (founder, 2026-10-02)

**Decision:** The grey iOS pop-up (`Alert.alert`) is not used anywhere. Confirmations (switch language, sign out) and short pickers (switch vehicle on Home, Reminders, Share) open our own bottom sheet, in the same frame as the capture sheet (13). One answer shows as a button (red when destructive) above Cancel; several answers show as a list. A plain error message ("couldn't snooze") is a toast.

**Spec for dev:** call `sheet(title, body, actions)` from `src/lib/sheet.ts` (same arguments as `Alert.alert`); it opens the `src/app/sheet.tsx` route. Don't add new `Alert.alert` calls.

---

### Q56: Switching between vehicles (founder, 2026-10-02)

**Decision:**
- **Home:** swipe the vehicle picture left/right to move to the next vehicle; dots under it show how many there are. The page it settles on becomes the current vehicle (same shared setting as before), with a light vibration.
- **Sheet:** tapping the vehicle name (Home, Reminders, Share) opens a switch-vehicle bottom sheet: picture, name, year and mileage per vehicle, a lime tick on the current one, a red dot on any vehicle with overdue maintenance, and a last row "Add a vehicle".
- **My vehicles:** the list and the detail screen show the vehicle picture instead of the small icon (icon stays for equipment).
- The generic confirm sheet (Q55) no longer shows lists; it is for confirmations only.

**Spec for dev:** `pickVehicle(currentId, onPick)` in `src/lib/sheet.ts` opens `src/app/switch-vehicle.tsx`. The pager lives in `Today` in `src/app/(tabs)/index.tsx`. `Item` takes `image` and `aside`. Don't put a `ScrollView` inside a fit-to-content sheet: it breaks the layout (so the sheet doesn't scroll; fine for a handful of vehicles).

---

### Q57: Motion rules, floating + button (founder, 2026-10-02)

**Decision:** The app moves, at a level between calm and playful: short movements, a light spring on entrances, a real pop only on rare happy moments.
- **Moves:** press feedback on every button and row (dips to 96%, rows 98%, the + 92%, settles back with a small overshoot); the toast slides in from the top and leaves the same way; the segmented pill, toggle knob, onboarding/tour step bars and Home car dots slide; Home's odometer card and priority list fade in fresh when the vehicle changes; rows rise in 50 ms apart when a screen first opens (Home, My vehicles, Reminders, vehicle detail, switch-vehicle sheet); success screens, tour slides and the empty Home pop/rise, with one success vibration; a ring pulses from the mic while it listens.
- **Never moves:** tab switching, numbers the user reads or edits (no count-ups), the expenses bars, anything idle or looping for decoration. Screen and sheet transitions stay the system's own.
- **Nav bar:** the + floats: a 60pt lime circle lifted above the bar, ringed in the bar's colour. The "Log what you did" button on Home is removed (same action).
- **Reduce Motion** (phone setting) is respected: changes still happen, without the movement.

**Spec for dev:** shared values in `src/lib/motion.ts` (`EASE_OUT`, `BACK_OUT`, `rise()`, `POP`, `SWAP`). Use `PressableScale` (not `Pressable`) for buttons and cards, `Rise` for entering rows (not inside virtualized lists). State changes use Reanimated CSS transitions; their curves must come from `cubicBezier()`, a CSS string throws. CSS transitions don't follow Reduce Motion by themselves: gate them with `useReducedMotion()` as `PressableScale`, `Choice` and `Toggle` do.


---

## Voice logging: free speech to a list of records (2026-10-03)

The user speaks freely; an AI returns a list of records (maintenance, expenses, odometer update) that the user reviews on one screen and saves together. Strings: `capture.batch.*`.

### Q58: Review list screen text (PM, 2026-10-03)

**Decision:** Header "راجع سجلاتك" / "Review your records". Big title "هذا ما فهمناه" / "Here's what we understood". The transcript box is labelled "ما قلته" / "What you said". A small line under the cards says "اضغط على أي سجل لتعديله." The save button shows the count only when there is more than one card: "احفظ السجل" for one, "احفظ الكل (3)" for several.
**Why:** "Save all (3)" avoids Arabic number grammar (2 / 3-10 / 11+) and tells the user exactly how much will be saved.

### Q59: Card content (PM, 2026-10-03)

**Decision:** Every card has a small kind tag (Maintenance / Expense / Odometer), a title and a one-line subtitle. Parts the AI did not find are left out, never shown as "not mentioned".
- **Maintenance:** title is the service type. Subtitle is reading · cost · date, for example "48,200 كم · 650 ج.م · اليوم".
- **Expense:** title is the category (existing `expenses.chip` words). Subtitle is amount · place · date.
- **Odometer:** title "قراءة العداد". Subtitle is the new reading with its unit.
- **Vehicle name:** shown next to the kind tag only when the user has more than one vehicle.

**Why:** The card must be readable in one glance. Showing the vehicle only when it can be ambiguous keeps it short.

### Q60: Date not mentioned (PM, 2026-10-03)

**Decision:** Stay silent. The card shows "اليوم" / "Today" in the date position, like any other date. No banner or warning.
**Why:** Today is the right guess almost every time, the date is visible on the card, and the card opens for editing in one tap.

### Q61: Expense with no amount (PM, 2026-10-03)

**Decision:** The card stays in the list with an amber line: "أضف المبلغ لنتمكن من الحفظ". Tapping opens the add-expense form. The save button is disabled while any such card exists; the same amber line is repeated above the button. The save button never skips a card silently.
**Why:** Skipping would quietly lose what the user said. Disabled plus a visible reason always has a way out.

### Q62: User removes every card (PM, 2026-10-03)

**Decision:** The same screen shows an empty state with the transcript still visible. Title "لا يوجد ما نحفظه", body "حذفت كل السجلات. سجّل مرة أخرى أو أدخل السجل بنفسك.", buttons "سجّل مرة أخرى" (back to the recorder) and "أدخل يدوياً" (manual entry).
**Why:** Two clear next steps, no dead end, no new screen.

### Q63: AI understood nothing (PM, 2026-10-03)

**Decision:** An empty list lands on the same empty state as Q62, with the body "لم نفهم أي سجل من كلامك. جرّب مرة أخرى بجملة أوضح، أو أدخله يدوياً." If there is no transcript at all (silence), the recorder's own `capture.voice.noSpeech` message applies instead.
**Why:** Showing what we heard lets the user see whether the problem was the recording or the sentence.

### Q64: AI call failed (PM, 2026-10-03)

**Decision:** The user goes straight to manual entry with the note "تعذّر فهم التسجيل الآن. أدخل السجل يدوياً." No blame, no mention of servers.
**Why:** Manual entry is the trustworthy fallback and it already exists. A retry button would loop users on a bad connection.

### Q65: Daily limit reached (PM, 2026-10-03)

**Decision:** Same route as Q64, with the note "وصلت إلى حد التسجيل الصوتي اليوم. أدخل السجل بنفسك، وسيعود التسجيل الصوتي غداً." The number (30 a day) is never shown.
**Why:** The user is told why and that it is temporary, and logging is never blocked.

**Spec for dev (as built):** the limit is only known when the recording is sent, so the note appears after the user taps done, not before recording.

### Q66: Recording reaches 90 seconds (PM, 2026-10-03)

**Decision:** Auto-stop and continue to the review list. One hint replaces the usual one from 75 seconds: "اقتربت من الحد الأقصى. سننهي التسجيل تلقائياً." No countdown.
**Why:** Nothing is lost, because the review list is where the user fixes things.

### Q67: Success after saving several records (PM, 2026-10-03)

**Decision:** Reuse the success screen (43) with `kind: 'batch'`. Title is the existing `feedback.success.logTitle`. Body: "حفظنا سجلك." for one, "حفظنا سجلاتك (3)." for several. If any saved reading was flagged as unusual, one more sentence: "إحدى القراءات بدت غير معتادة، لذا وُضعت عليها علامة للمراجعة." Same two buttons.
**Why:** The user must know about a flag even in a batch, but it is one sentence, not a list.

### Q68: Some cards saved, one failed (PM, 2026-10-03)

**Decision:** Saved cards leave the list, so nothing can be saved twice. Failed cards stay with a red line "لم يُحفظ، حاول مرة أخرى". A note at the top: "حفظنا {{saved}} من {{total}}. تعذّر حفظ الباقي وما زال في القائمة." The save button then saves only what is left.
**Why:** No lost data and no duplicates. Retry is one tap.

### Q69: Retire the clarify screen, Q18 (PM, 2026-10-03)

**Decision:** Q18's one-question screen (17, interval vs product name) is removed. The AI decides (an oil named by its distance, "زيت 10 آلاف", sets the interval) and the review list is where the user corrects it. Q18's speech-permission fallbacks still apply.
**Why:** One confirmation point beats a one-question interruption before it.

**Spec for dev:** when a card is opened from the list, the form's main button reads "تم" / "Done" and returns to the list instead of saving.

### Q70: Voice AI, limits and scope (founder, 2026-10-03)

**Decision:**
- **AI:** Google Gemini 3.8 Flash, bought directly from Google (not through OpenRouter). It hears the recording itself and is the expected best on Egyptian Arabic mixed with English. About 7 cents per user per month at 20 recordings of 30 s (about $70 per 1,000 users). OpenAI (two steps, a misheard word gets carried into the record) and OpenRouter (same prices plus a 5.5% top-up fee) were considered and dropped. Cheaper Gemini models are tried by changing the `GEMINI_MODEL` secret; keep the cheapest that passes the test on real voice notes. The partner developer's function is dropped.
- **The recording itself is sent** (the phone's live text is only a preview, and the fallback when no recording exists: simulator, Android below 13).
- **One recording can create:** maintenance records, expenses (fuel, parts, insurance, registration, other; parking counts as other), an odometer update, and the "next due" interval of a logged service. Free reminders ("remind me on 1 December") are a later feature (`docs/IDEAS.md`).
- **Always review, then save all.** Nothing is saved before the user confirms.
- **Guards:** real accounts only, 30 recordings per user per day, about 90 seconds each, recordings are not stored.
- **A spoken reading lower than the vehicle's current one is never written silently:** the odometer card is blocked with "أقل من القراءة الحالية" until the user fixes or removes it (same spirit as Q9). Lowering a reading stays on the update-odometer screen, which asks for a reason.
- A maintenance cost is never also listed as an expense (the database already turns a log's cost into an expense).

---

## Update odometer: slider and camera (2026-10-03)

### Q71: Update odometer, three ways (Shady, 2026-10-03)

**Decision:** The reading can be set three ways: voice (through the + button, Q70), the slider, and the camera.
- **Slider:** redrawn light, with a big number that rolls like a car's odometer, following the founder's reference video. It replaces Q53's dark panel and the page's own microphone (voice now lives on the + button).
- **Rolling number:** this is the one screen where a number counts/rolls. It is an exception to Q57's "no count-ups".
- **Typing:** tapping the big number still lets the user type.
- **Camera:** reads the kilometer digits on the phone itself first (free, offline). If real dashboards read badly, Gemini becomes the fallback.
- **The camera never saves by itself.** Nothing is saved until the user taps "Save reading".

**Spec for dev:** supersedes the ruler and page-microphone parts of Q53. The saving rules (a lower reading needs a reason and is flagged) are unchanged. One Reanimated shared value drives `RollingNumber` and `OdometerRuler`; the app root is wrapped in `GestureHandlerRootView` for the ruler's drag.

### Q72: Camera reading, wording and behaviour (PM, 2026-10-03)

**Decision:**
- **Row on the page:** "اقرأه بالكاميرا" / "Read with camera", subtitle "Point it at the number under the speedometer."
- **Scanner:** dark full screen with a wide, short camera window (the shape of an odometer display), one line of hint, torch and close buttons. No shutter button. Only what is inside the window is read.
- **A number is accepted only if** it is at or above the last saved reading, not unbelievably far above it (1,000 km a day since the last update, at least 5,000 km), and two looks in a row agree. Then the scanner closes and the number rolls into place.
- **After about 8 seconds with no reading:** the scanner stays open and offers one action, "Type it instead", which closes it and puts the cursor in the number.
- **Permission denied:** one plain line and a button that opens the phone's settings.
- **After a successful read:** one line under the ruler, "قرأناه من الكاميرا. راجعه ثم احفظ." It goes away when the user changes the number.
- **No camera on the device:** one calm line and the "type it" action.

**Why:** Dashboards are dark and digits are easy to misread, so the user must always check before saving. A single way out is clearer than two.

**Spec for dev:** strings under `odometer.scan`; picking the number is `pickReading()` in `src/lib/odometerScan.ts` (checked by `npm run check`).

### Q73: Camera sees a number that doesn't fit the saved reading (dev, 2026-10-04; founder can overrule)

**Decision:** When the camera clearly reads a display-like number (four digits or more, the same in two looks) that is lower than the saved reading or far above it, it no longer ignores it. The scanner pauses and says "قرأنا 205,343، وهو أقل من القراءة المحفوظة (250,500). هل نستخدمه؟" with "استخدم هذا الرقم" and "حاول مرة أخرى". Using it only fills the page; a lower reading still needs a reason there, and nothing is saved before "Save reading".
**Why:** On the first phone test the camera read nothing, because the test car's saved reading was above every dashboard tried. Silence looks broken; a wrong saved reading is exactly when the user needs the camera.

### Q74: Camera: instant read, big number, confirm saves (Shady, 2026-10-04)

**Decision:** After the first phone test the founder asked for the camera to be fast and to finish on the scanner itself. The first clear number is accepted (no waiting for two looks) and shown large on the scanner with "تأكيد وحفظ" / "Confirm and save" and "حاول مرة أخرى" / "Look again". Confirm saves the reading and leaves the page. This replaces Q72's "rolls into place, then Save" and Q73's "use it?" question: a number that is lower than the saved reading, or far above it, is shown the same way with a one-line note. A lower one still cannot save without a reason, so Confirm puts it on the page and asks for the reason there.
**Why:** The user is looking at the number when confirming, so the second look and the extra Save tap only added waiting.

**Spec for dev:** pictures are taken at 1920x1080 on iPhone with no pause between looks. Test builds show the timing of each step under the camera window.

### Q75: Camera reads live, on iPhone and Android alike (Shady, 2026-10-04)

**Decision:** The picture-by-picture reader was still too slow, so the camera now reads the video as it streams: the number is picked up while the user is still aiming. A number counts when two frames in a row agree (a fraction of a second), then Q74's big number and "Confirm and save" follow. The same code runs on iPhone and Android; an iPhone-only fast path with a slower Android fallback was rejected. Standing rule from the founder: every feature must work, with the same feel, on both platforms.
**Why:** "Point and it reads" only feels right when it is instant, and the two platforms must not drift apart.

**Spec for dev:** `react-native-vision-camera` v5 + `react-native-vision-camera-ocr-plus` (Google ML Kit on both platforms, on the device, no cost) replace `expo-camera`, `expo-image-manipulator` and `expo-text-extractor`. Only the middle band of the frame is read (`scanRegion`), matching the window. `pickReading()` / `pickOutlier()` are unchanged.

---

## Store release prep: sign-in, privacy, errors (2026-10-05)

### Q76: Google sign-in on phones without Google services (PM, 2026-10-05)

**Decision:** On phones without Google services (Huawei), the "Continue with Google" button is hidden. Email sign-in and "Continue as guest" stay. Huawei ID sign-in goes to `docs/IDEAS.md` for later.
**Why:** Today the button opens a Google dialog and then an English error. A button that cannot work is worse than no button, and Huawei ID is a large job that is not needed to launch.

**Spec for dev:** check once at startup whether Google services exist; if not, do not render the button (and its "or" divider). Add the Huawei ID idea to `docs/IDEAS.md`.

### Q77: Guests can delete their data (PM, 2026-10-05)

**Decision:** On the "create an account" gate screen (screen 37), a small quiet text link at the bottom: "Delete my guest data". It opens the existing delete-account confirmation screen with guest wording ("Delete your guest data?"). After deleting, the app signs the guest out and returns to the Welcome screen, with a short toast.
**Why:** A guest's vehicle lives on our servers, and the stores expect every user to be able to remove their data. The Account tab is locked for guests, so the gate screen is the only place they land. A quiet link keeps the main goal (create an account) the loudest thing on screen.

**Spec for dev:** same deletion call as `feedback.deleteAccount`, different strings (`feedback.deleteGuest.*`, `toast.guestDeleted`). The link is shown only to guests.

### Q78: Telling users that voice goes to an AI service (PM, 2026-10-05)

**Decision:** One small muted line on the voice recording screen, under the hint, always visible: no pop-up, no extra tap. It says the recording is sent to an AI service to write the records and is not kept. The full explanation (Google's Gemini, what is sent, what is not stored) goes into the privacy policy.
**Why:** The user is told before recording without being slowed down. A pop-up would be tapped away without reading; a line that is always there is honest and costs nothing.

**Spec for dev:** string `capture.voice.aiNotice`; the privacy page on the website must name the AI service before release.

### Q79: Voice logging without a built-in speech service (PM, 2026-10-05)

**Decision:** On phones with no built-in speech service (Huawei, Android 12 or older), the phone records the voice and sends it directly; the AI writes the records as usual. Because no words appear while speaking, the screen keeps the same listening animation and shows one calm line in place of the live words: "We're recording. Your records appear when you tap done." The review screen afterwards is identical.
**Why:** Silent fallback to manual entry took the best feature away from exactly the phones that need it. Saying plainly why no words appear stops people thinking it is broken.

**Spec for dev:** string `capture.voice.noPreview`; no change to the review, limits (Q70) or the "recordings are not stored" rule.

### Q80: Agreement line at sign-up, links in Account (PM, 2026-10-05)

**Decision:** Under the "Create account" button: "By creating an account you agree to the Terms and the Privacy Policy", both names are links to the website pages. No checkbox. In the Account screen footer: Privacy, Terms and Support links, each opening the website page in the app's language.
**Why:** The stores require the links to be reachable; a checkbox adds a step and a way to fail without adding legal weight over the clear line.

**Spec for dev:** strings `auth.register.consent*`, `account.terms`, `account.support`. The three pages must be live before store review.

### Q81: Friendly error messages (PM, 2026-10-05)

**Decision:** Eleven screens show the server's raw English message to Arabic users. Replace all of it with a fixed set of friendly messages in both languages: generic, network, wrong login, email already used, email not confirmed, too many attempts, weak password, same password, Google sign-in failed. Anything not recognised shows the generic message. Raw server text is never shown on screen. A full-screen "Something went wrong" fallback with a "Try again" button covers crashes.
**Why:** An English technical line is meaningless to an Arabic-first user and looks broken. Fewer, clearer messages are enough.

**Spec for dev:** one helper turns an error into one of the `errors.*` keys; the raw message goes to the log only. Strings under `errors.*`, `errorScreen.*`, `notifPrefs.saveError`.

### Q82: Password minimum is 8 characters (PM, 2026-10-05)

**Decision:** New passwords need at least 8 characters (was 6). People who already have a shorter password keep it and can sign in; the rule applies when they create or change one.
**Why:** Security hardening before launch at almost no cost to users.

**Spec for dev:** change the app check and the Supabase minimum password length (in `config.toml`, aligned first because it applies on push). Email links now work only on the phone that requested them and expire; the failure message is `auth.login.linkExpired`.

### Q83: Target age and content rating on the store forms (PM, 2026-10-05)

**Decision:** Declare the target audience as **18 and over** on Google Play, and the equivalent on Huawei AppGallery. Content rating questionnaire: answer "no" to everything (no ads, no purchases, no chat between users, no location, no violence or similar content); data collected is account, vehicles and voice recordings, declared as such.
**Why:** The app is for people who own and drive vehicles, so adults. Picking an under-18 band would trigger the extra Families requirements for no benefit. The privacy policy says "not directed at children under 13"; that stays true and does not conflict.

### Q84: Share links become normal web links (Shady, 2026-10-05)

**Decision:** Share links are `https://bestim-eg.com/receive?token=...`. They open a small page on the website with an "Open in Bestim" button and store buttons (app not installed yet). This replaces the `bestim://` links, which chat apps do not make tappable. It supersedes the "paste field only until Phase 6" part of Q43; the paste field stays as a backup.
**Why:** A link people can tap in WhatsApp is the whole point of sharing. Founder approved on 2026-10-05.

**Spec for dev:** the app must handle the web link (Android App Links / iOS Universal Links) as well as `bestim://`; the website page is a `bestim-landing` task. Note it in `docs/UPDATES.md`.

### Q85: The app needs Android 8.0 or newer (dev, 2026-10-10; founder can overrule)

**Decision:** The smallest Android version the app installs on moves from 7.0 to 8.0 (released 2017).
**Why:** The first Android build of the release code failed: the part that reads the odometer with the camera only works from Android 8.0. The alternative was shipping Android without the camera reader, which breaks the rule that every feature works the same on both platforms (Q75). Phones still on Android 7 are a very small share.

**Spec for dev:** `expo-build-properties` in `app.json` sets `android.minSdkVersion` to 26. The camera text reader (`react-native-vision-camera-ocr-plus`) declares 26 itself; the app's lower default was overriding it and its native code would not compile.


### Q86: Cars only, picked from a list (founder, 2026-10-10)

**Decision:** Bestim is for cars only. Motorcycles, equipment and the "operating hours" reading are removed. Brand, model and year are picked from a list; the owner types the car by hand only when it is not on the list. Eight car types stay, each with its picture: sedan, hatchback, SUV, coupe, sports, convertible, pickup, van. Station wagons count as hatchback, minivans and microbuses as van. This replaces the type list of Q52 and the km / hours switch of Q5.
**Why:** Founder request before the first test build: a typed brand and model gives messy data and a slow first step; a picked car gives clean data and lets the app show the right picture straight away.

**Spec for dev:** the list lives in the database (`car_makes`, `car_models`), filled from `supabase/car-catalog.csv` by `scripts/car-catalog.ts`; the review copy is `../docs/car-list.xlsx`. It is built for Egypt first, with Arabic and English names. A vehicle keeps `make` / `model` as text (the English names) plus `car_model_id` (empty when typed by hand); `vehicleName()` shows the name in the app language. The database still accepts the old hours unit so no old row breaks, but the app never offers it.

### Q87: First run is car first, account after (founder, 2026-10-10)

**Decision:** New order: Splash → Language → Intro slides → Car setup → Odometer → Save your car (create an account, or later) → First log (optional) → Home. "Get started" quietly opens a guest session so the car can be saved before any form. The intro is one swipeable screen of three slides built from real app pieces, on a light background, and it replaces both the three tour screens and the Welcome screen. The splash continues into a short logo animation with the tagline. This replaces the order of Q8.
**Why:** The first minutes decide whether someone keeps the app. Seeing your own car appear before being asked for an email is a better first impression than a sign-up form. Guests could already become full accounts and keep their car (Q17), so nothing new is needed underneath.

**Spec for dev:** the car is saved at the end of the odometer step (that is also when `onboarding_completed` is set), so closing the app mid-way never creates a second car. Motion follows Q57.

### Q88: The odometer camera gets an AI backup (founder, 2026-10-10)

**Decision:** The phone still reads the number itself first. If it has not managed after about two seconds, the app takes the picture and the AI reads it. The owner always confirms the number. The backup is for full accounts only, with its own daily limit.
**Why:** The on-phone reader cannot read digital segment displays, which many cars have. The partner's notes preferred no AI for the odometer; the founder chose accuracy on every display over that, with the phone still doing the work whenever it can.

**Spec for dev:** new Edge Function `read-odometer`, counted by `bump_scan_usage()`. Guests get the on-phone reader and typing. The lag came from sending every camera frame to the app; the reader now reports about five times a second and only when the text changes, and two reads a quarter of a second apart must agree.

### Q89: Voice follows the partner's cases file, logging only (founder, 2026-10-10)

**Decision:** This round voice only records things; answering questions about history and spending waits. Rules taken from the cases file:
- Fuel, car wash, parking and tolls are quick running costs with their own expense category, never a maintenance job. "Car Wash" is no longer offered as a service when logging by hand (old logs that use it stay as they are).
- Money said about a part or a service ("paid 1,200 for the battery") is that maintenance job with the cost filled in.
- Money with no clear purpose ("paid 1,000 on the car") becomes an expense with no category; the owner must choose one before saving.
- Extra remarks go into a Notes field on the maintenance record, in the owner's own words.
- Arabic, English, mixed and Franco-Arabic sentences are all understood the same way.
- A local keyword parser and phone-only transcription are not built; the side-by-side test decides whether they are worth it.
**Why:** Founder scope for the test build. Money already creates a linked expense through the database (Q28), so that rule needed nothing new.

**Spec for dev:** the instructions, answer format and both AI services live in `supabase/functions/process-voice-log/understand.ts`. The secret `VOICE_PROVIDER` picks `gemini` (default) or `openai`. `scripts/voice-eval.ts` runs the same cases through both on a laptop and prints correct answers and timings; the recording list for real voices is `docs/voice-test-sentences.md`. With ChatGPT a recording takes two steps (speech to text, then understanding) and raw `.aac` recordings from some Android phones still go to Gemini, so the Gemini key stays. **Open:** a voice note also shows under "Reason for replacement" on the part history page; and ChatGPT keeps the text of what was said for 30 days for abuse monitoring, which the in-app notice ("We don't keep it") does not cover.

### Q90: Records get categories, their own fields, and a Car log (CEO + Shady, 2026-10-10)

**Decision:**
- Every record sits in a tree: category → subcategory → service. Running costs (fuel, wash, parking, tolls, papers, parts) are in the same tree. The draft is `../docs/record-categories.xlsx`; Ahmed and Shady correct it before it goes in.
- The form shows extra inputs that fit the service (oil grade, tyre size…). Not every service reminds: running costs and one-off repairs never do.
- Every service that reminds has a default distance. The form has "Next maintenance after (km)"; left blank, the default applies.
- The log page is the **Car log** («سجل السيارة»): maintenance, running costs and odometer readings together, filtered by kind, category, subcategory and service. This replaces the four chips of Q11.
- Fuel can take litres and the reading; consumption shows once two fill-ups have both.
- Reminders stays its own page. A separate **Notifications** page lists every alert and is built so server push can feed it later.
- Voice works offline: the recording waits and is written up when the phone is back online, then the owner reviews it as usual.
**Why:** CEO review before the test build: the app has many kinds of records, not only maintenance, and one identical form did not fit them.

**Spec for dev:** `record_categories`, new columns on `service_types` / `maintenance_logs.details` / `expenses.liters` + `odometer_reading`, `odometer_readings` filled by a trigger (`20261011090000_record_catalog.sql`). "Car Wash" as a service is retired (no category, no reminder); old logs keep it.

### Q91: Fuel consumption between full tanks, shown on Home and in the Car log (Shady, 2026-10-11)
**Decision:**
- The fuel form has a "Full tank" switch (on by default). Consumption is measured from one full tank to the next: the distance ÷ every litre put in between (partial fill-ups included). A partial fill-up never closes a figure on its own.
- The average shows on the car page (as before), as one row on Home (hidden until there is a figure), and each fuel row in the Car log shows the km per litre of the full tank that closed it.
- Consumption uses the car's whole fuel history, not the 6-month money window.
**Why:** Treating every fill-up as full gave wrong numbers after a partial fill-up.

**Spec for dev:** `expenses.full_tank boolean not null default true` (`20261011090200_fuel_full_tank.sql`; older rows count as full), `consumption()` in `src/lib/fuel.ts`, `useFuelFills()` in `src/lib/queries.ts`.

### Q92: Notifications page kept on the phone; the bell opens it and shows a dot (Shady, 2026-10-11)
**Decision:**
- A **Notifications** page lists every alert the phone has shown (due soon, overdue, update your odometer, weekly summary), newest first and grouped by day. Tapping one opens what it is about and marks it read; "Mark all as read" clears the dots.
- The Home bell opens this page (it used to open Reminders) and shows a dot while something is unread. This replaces Q13's "no badge".
- The list lives on the phone only and is cleared on sign-out. Server push (Phase 6) adds to the same list.
**Why:** Q90 asked for a page with every alert; on-device is enough until server push exists.

**Spec for dev:** `src/stores/notifyInbox.ts` (persisted): `syncNotifications()` records what it schedules, and on the next sync anything whose time has passed moves into the list. Page: `src/app/notifications.tsx`.

### Q93: Offline voice: the recording waits on the phone, is written up when back online, then reviewed (Shady, 2026-10-11)
**Decision:**
- Full accounts can record by voice with no connection. Offline, the app records directly (the phone's live text needs the network on most phones). Tapping Done keeps the recording on the phone and shows "saved, we'll write it up when you're back online". Guests still need a connection.
- When the connection returns (or the app is opened again), waiting recordings are sent one at a time. A ready one shows as "Recording ready to review" on Home and at the top of the Car log, and joins the Notifications page. Nothing is saved without the owner's review, as in Q61.
- If the AI fails or the daily limit is reached, the row says so; the owner can try again or delete it. The audio is deleted once written up (Q70), when deleted, and on sign-out.
- If the connection drops while sending from the voice screen, the recording goes to the queue instead of being lost. An AI error still goes to manual entry (Q64).
**Why:** Q90: owners often log at the workshop or garage, where the signal is weak.

**Spec for dev:** `src/stores/voiceQueue.ts` (persisted list; audio files in `Paths.document/voice-queue`), `src/lib/voiceSend.ts` (`sendVoice`, `queueVoice`, `processVoiceQueue`, `dropVoice`), run from `_layout.tsx` on reconnect and app resume. Card: `src/components/VoiceQueueCard.tsx`. Opening a ready item fills `useVoiceBatch` with its `queueId`; a save in `capture/review-all` removes it from the queue.

### Q95: Home keeps its layout, shown more clearly ("design A") (founder, 2026-10-11)
**Decision:** same information and order as before, organised better (after the Q94 redesign was undone):
- Dark top as one column: greeting and bell → the car (smaller) → the car's name as a tap-to-switch pill with the swipe dots under it → the odometer as a see-through strip with its unit and the lime update button.
- "Today's priority": the top 3 (Q10) in one white card split by lines; an overdue line in red.
- This month's expenses (total + 6 bars, Q14) and fuel consumption (Q91) share one white card; fuel shows only once there is a figure.
- The Car log row was removed from Home (founder, 2026-10-11); it still opens from the car page (09: "All records" and "Tire history").
**Why:** The founder chose design A from the "Same layout" mockups (artifact "Bestim Home Options") and asked for no new information.

### Q96: Home's cards keep one shape for every car and every state (founder, 2026-10-11)
**Decision:** switching cars never removes a card or swaps it for plain text.
- "Today's priority" is always the same white card. Its states: loading (a grey placeholder row), the top 3 (Q10), "All on schedule" (mint tick; opens the car's reminders) when nothing is due, and "No services logged yet" (sky plus; opens the capture sheet) for a car with no tracked parts.
- The expenses card always has its fuel line; until two full tanks give a figure it reads "Add 2 full tanks".
**Why:** The founder wants the same layout whatever the car's data.

### Q97: Odometer camera reads on the phone only; recovery of the reader (founder, 2026-10-11)
**Decision:**
- Reading stays on the phone, to keep AI cost at zero. The AI backup (Q88) is switched off: the app only calls it when built with `EXPO_PUBLIC_ODOMETER_AI=on`, and the `read-odometer` function only answers when `ODOMETER_AI=on` is set. Turning it on is the CEO's call (cost table in the plan / CEO page).
- Fixes from the code review (the camera picture itself was correct; the number picking was not):
  - Look-alike letters inside number-like words become digits (O/D→0, I/l→1, Z→2, S→5, G/b→6, B→8, g/q→9); labels and glued units are dropped ("ODO134550km"); a reading split in two ("134 550") is matched joined, only against the expected range.
  - Agreement is real: a number counts once it wins 3 of the last 5 reads sampled at least 200 ms apart (the reader hands its last result back on most frames). This replaces Q75's "two reads 250 ms apart".
  - The reader only looks at the band the window shows (37–63% of the picture), so speed and RPM numbers around it are left out.
  - Full HD frames, a zoom button for small LCD digits, and tap the window to focus.
  - Test builds show what was read, the numbers found, the pick and the votes; tapping it shares the raw text so failures become test cases.
- iPhone reads with Apple Vision (`@chuksdengr/vision-camera-ocr`, accurate mode, no language correction), keeping only lines in the window band, at most every 300 ms. Android keeps ML Kit (`react-native-vision-camera-ocr-plus`) with the same band. Both feed the same picking and voting rules, so the screen behaves the same on both (Q75).
- Next: the CEO picks between our own small model and the Anyline SDK for segment displays (phase 3), with the AI cost table alongside.
**Why:** On the founder's iPhone the reader failed on every dashboard type, even with the AI on.
- **Round 2 (founder test, 2026-10-11: better, but inconsistent and slow):** reads are combined digit by digit (the most common digit at each position across the last 6 reads, 2/3 majority, at least 3 reads), so a flickering segment digit no longer blocks the reading. The same believable number (5+ digits, at or just above the saved reading) twice in a row counts at once. iPhone reads every 200 ms. While nothing is found, the exposure cycles normal → darker → brighter every 1.2 s, for backlit LCDs, glare and night. No test text under the camera window any more; in test builds a long-press on the window shares what was read.

### Q98: + opens one quick-add sheet (founder, 2026-10-12)
**Decision:** The + button opens a single sheet for maintenance, running costs and (on the same form) the reading: a "say it" row, the owner's most used services as chips, amount, date, and the rest under "More details". Saving closes it with "Saved · Undo". The voice/manual chooser, the review screen and the success screen are gone for hand entry. Voice keeps its review list.
**Why:** The founder found the app needed someone who already knew it. An oil change went from 5 screens and 8 taps to 1 sheet and 3 taps. Layout approved from the mock-up in `../docs/ux-mockup/`.

### Q99: Edit freely for 24 hours, then with a reason (founder, 2026-10-12)
**Decision:** A record can be changed directly during its first 24 hours. After that a short reason is asked and the original stays visible, as before. Expenses can be opened and edited.
**Why:** Fixing a typo should not need an explanation; changing old history should leave a trace.

**Spec for dev:** `guard_log_edit` trigger + `correct_log` (`20261012090000_edit_delete_rules.sql`); `isFresh()` in `src/lib/quickAdd.ts`.

### Q100: Records and expenses can be deleted, with Undo (founder, 2026-10-12)
**Decision:** Delete removes the row at once with "Deleted · Undo" for five seconds. Deleting a record removes its automatic expense and steps the car's reading back if that record set it. The car counts records removed after their first day, so a shared history can say how many were removed.
**Spec for dev:** `src/lib/removeRecord.ts`; `log_removed` trigger; `vehicles.removed_records` (not shown anywhere yet).

### Q101: A car's reading never goes down by hand (founder, 2026-10-12)
**Decision:** A new reading cannot be lower than the current one, and a record dated today cannot carry a lower reading (an older-dated record can). A wrong reading is fixed by editing or deleting the record that set it. This replaces "a lower reading needs a reason" (Q20).

### Q102: First run in three screens, and guests can add records by hand (dev, 2026-10-12; founder can overrule)
**Decision:** Intro → add car (brand, model, year chained; reading on the same screen) → Home. No language screen (the phone's language, with a switch on the intro), no "first log", "save your car" or success screens; guests get a dismissible "save your car with an account" card on Home. A guest can open + and save by hand; voice, the other tabs, export, sharing and reminders still need an account. This replaces the order of Q87 and the guest limits of Q17 for +.
**Why:** With the car first, blocking a guest's first record with a sign-up form would undo the gain.

### Q103: No guest mode: sign in or sign up at the door (founder, 2026-10-12)
**Decision:** The welcome screen is the intro slides plus two buttons, "Create account" and "Sign in". Nothing in the app is usable without an account. A new person signs up first, then adds the car. "Continue with Google" is on both screens: an existing account is signed in, a new one is created. Old guest sessions from test builds are taken to Create account and keep their car.
**Why:** The founder found the app always treated him as new and wants a clear door. It also closes the gap where anyone could make unlimited guest accounts.
**Replaces:** the guest parts of Q17 (guest limits and the feature gate), Q77 (guest data deletion), Q87 (the order of first run) and Q102 (guests adding records by hand and the "save your car" card).

### Q104: Splash animation, then onboarding, then sign in (founder, 2026-10-12)
**Decision:** Three beats. (1) The splash builds the logo in about 2 seconds (lime slash sweeps in, the B settles, wordmark and tagline rise, fade). (2) Onboarding shows every time the app opens signed out: the slides with "Next" / "Get started" and a "Skip" link (hidden on the last slide). (3) It ends on Sign in, with a link to Create account. "Continue with Google" is the last element on both account screens, under the "or" divider.
**Why:** With the slides and the account buttons on one screen it no longer read as onboarding.
**Adjusts:** Q103's welcome screen.

### Q105: The first reading can wait, records cannot (founder, 2026-10-13)
**Decision:** When adding a car, the odometer reading is optional ("Don't have it now? You can add it later, before your first record."). Until the car has a reading, Home shows an "Add your car's reading" card, and the + button (and voice) asks for the reading first instead of opening the record sheet. Once the reading is saved, everything works as usual.
**Why:** The owner may not be next to the car when adding it. But records without a starting reading would make reminders and the history unreliable, so records wait for it.
**Spec for dev:** "no reading yet" = `vehicles.odometer_updated_at` is null (`current_odometer` stays 0, so a real 0 is still allowed); `hasReading()` and `openCapture()` in `src/lib/reading.ts`; migration `20261013090000_vehicle_reading_optional.sql` (drops NOT NULL on that column; apply it before release).

### Q106: Every screen has one clear next step (founder, 2026-10-13)
**Decision:** Four rules for every screen.
1. One main (lime) button per screen: what the owner came to do. It is pinned at the bottom and always visible.
2. Looking things up ("view history") is never the main button. It becomes a secondary button or a text link.
3. A screen that reports a problem offers the fix on the same screen (for example "Done, log it" and "Snooze a week" on a part that is due).
4. An empty screen always says what to do next, with a button.
**Why:** Screens that inform but do not lead lose the user: they read the screen and then do not know what to press.
**Spec for dev:** part, car page (pinned "Add a record" / "Update reading"), reminders, record, car log, export, share, notifications, check-your-email and success screens follow it. Snooze lives in `src/lib/snooze.ts`.

### Q107: A status screen shows a picture, one number and one button (founder, 2026-10-12)
**Decision:** The part screen reads like a picture, not a receipt: one ring (coloured by on time / due soon / late / snoozed), one big number with two words under it, three small icon tiles (last done, every, spent), and one big button ("Done", or "Add the last time" when never logged). Snooze is a small icon button next to it, only when due. History is an icon in the header. Words are the last resort. The old Part screen and Reminder screen were the same page twice, so they are now one screen (`/part`).
**Why:** Owners glance at the screen in a hurry; sentences and five label/value rows were too much to read.
**Spec for dev:** `src/app/part.tsx`, `src/components/PartStatus.tsx` (SVG ring, mirrored in RTL); `src/app/reminder.tsx` deleted, its callers (Reminders tab, success screen, notification links) now open `/part`. About 12 words on screen.
**Applied (2026-10-12):** the same rule now covers part rows (40pt state ring in place of the chevron, subtitle is just the number and unit: Home, Reminders, car page), the record screen (badge, title, cost, one chip, three tiles, one button + trash) and the car page (log rows with cost, picture empty states, pill links, icon-only Update reading).
**Update (2026-10-12):** the ring was replaced by the Bestim part library: drawings that fill like a tank, coloured lime (on time), amber (due soon) or coral (late), grey when snoozed. The part screen shows the drawing with the percentage of life left; rows show a 44pt drawing and "8%" or "Late"; record screens and log rows show the drawing without a gauge. Source in `assets/images/parts/source/`.
**Update (2026-10-12, mock-up):** Home and car-page part rows are "design 1" (tinted drawing square, name with the percentage or Late, life bar); Reminders is a two-column grid of "design 2" picture tiles; the fill never drops below a fifth of the drawing and the empty part is tinted in the state colour.

**Update (2026-10-13, style 6):** the part pictures are now rendered pictures ("style 6") in three status colours (lime, amber, red), sized in proportion to their card (a small card gets a small picture). Home shows ring badges, Reminders a grouped list (needs attention / on time / snoozed), the service page a dashboard arc. The tank fill is gone. Masters in `../assets/parts-3d/style 6/`.

### Q108: Screens move smoothly; the tapped car flies into the car page (founder, 2026-10-22)
**Decision:** Tabs cross-fade, the tab bar fades in and out, and the car page fades in instead of sliding. Tapping the car on Home (or on a My Cars card) makes that car fly from where it was into the car page header, and fly back on the back button. The 360° view moves to the small "360°" badge on the picture. Home's "View all" and fuel row open the page without the flight.
**Why:** The founder found switching between pages laggy, with pieces showing up before others. Of three animated ideas he chose "Car grows" (the other two were "Glide" and "Slide + stagger").
**Spec for dev:** `lib/carFlight.ts` (measures each car picture, registered by `CarPhoto slot=home|list|detail`) and `components/CarFlight.tsx` (the one flying copy, in the root layout; it only moves and scales, on the UI thread). The flight starts at the tap and aims at a fixed spot in the car-page header (`detailRect`, measured on an iPhone 16), so it never waits for the page to build; check that spot if the header layout changes. The car page is a root screen (`app/vehicle/[id].tsx`, `transparentModal` + fade) so the page under it (Home or My Cars) stays alive and the car can fly back. Tabs use `animation: 'fade'`; Expenses is built at launch. Traps found: RN mirrors `left` in right-to-left, so the overlay converts physical x; Home's pager reports its car a page off sideways, so Home's x is centred in code.
**Known gap:** the fade means iOS swipe-back probably does not work on the car page; the back button does. The green top bar (`AppBarOverlay`) still animates after the page mounts; if it still feels late on a phone, drive it from the route instead of from effects.
**Replaces:** Q57's "tab switching never moves" and "system transitions".

### Q109: Pull to refresh stays the normal spinner (founder, 2026-10-22)
**Decision:** The car-on-a-road animation in the green bar is removed. Every screen shows the system spinner (lime on Home). The founder looked at three car ideas (spinning wheel, fuel gauge, check-engine light) and chose to keep the normal one. The three ideas are kept in `../docs/IDEAS.md`; none is built.
**Spec for dev:** `components/Refresh.tsx` (`useRefresh(offset, tint)`); the `useRefreshing` store is gone.

### Q110: Update-odometer page is a dark "cockpit" with a 3D dial (founder, 2026-10-22)
**Decision:** One dark card holds the back button and title, a big dial with the rolling digits inside it, a "+N km since last" chip, and the ruler. Below it: when the last reading was, then "Read with camera" and Save. The needle sweeps 240° over the 1,500 km driven since the last saved reading (red chip beyond that). Saving, the lower-reading block, typing and the camera scan are unchanged.
**Why:** The founder wanted the page in the same 3D look as the parts and cars. Of three layouts he chose "B · Cockpit".
**Spec for dev:** `components/OdometerDial.tsx` (face in code for now; the needle is a separate overlay, so the face can become the 3D picture in one line). The picture is made by hand in Gemini with `docs/gemini-odometer-prompt.md` (no needle, no digits, light and dark), then cut out like the parts. **Open: the picture does not exist yet.**

### Q111: Expenses are Month or Year, with a line chart you swipe (founder, 2026-10-22)
**Decision:** Only two toggles, Month and Year (no "All"). Month draws one point per day, Year one per month, as a smooth line on the dark block with a dot you can tap or drag. Swipe the chart (or use the arrows) to move between months or years, through all the history. Under it: average, highest and change vs the previous period, then the breakdown and the list for that period. The chart keeps time running left to right even in Arabic: swipe right = earlier.
**Why:** Of three designs the founder chose "C · Line + tiles".
**Spec for dev:** `components/ExpenseChart.tsx`, `lib/expensePeriods.ts` (+ check). `useExpenses` now loads the whole history (one request, up to 1,000 rows; a heavy user's oldest rows would drop off, noted in the code). Side effect: the car page's "Total paid" and Logs list now cover all history instead of the last 6 months or the year.

### Q112: Small fixes from the founder's test (founder, 2026-10-22)
**Decision:** (1) An empty VIN on the car page shows "—" like the other empty fields. (2) My Cars cards lose the status line under the car; the health ring is the only indicator (Home's "all on schedule" row stays). (3) On the car's Logs tab, a filter with no results keeps the total and chips and says "No matches" (before, the whole tab was replaced by "No records" and you could not get back to "All").
**Spec for dev:** `components/CarTabs.tsx` (`LogsTab`), `app/(tabs)/vehicles/index.tsx`.

### Q115: Widget buttons act on their own, through a limited "widget key" (founder, 2026-10-23)
**Decision:** On the widgets (iPhone and Android) these work without opening the app: **raise the km** (chips +10 / +50 / +100, then Save), **mark the next service done**, **snooze a reminder for a week**, and **switch car** (arrows, only when there is more than one car). Voice, scan odometer, fuel and expense still open the app (they need the microphone, the camera or typing). The widget cannot lower the km (corrections stay in the app) and cannot add more than 5,000 km at once.
**How it stays safe:** a widget still holds no login. After sign-in the app asks the server for a random "widget key" that can do only those three things for that owner's cars and cannot read anything. The server stores only its hash; a new sign-in replaces the key; sign-out wipes it from the phone; 60 actions per hour per key; a service can be marked done only once per day from the widget (a double tap cannot write two records).
**Why:** the founder wanted a good experience without opening the app for every action. A shared login was rejected: two apps refreshing the same login can sign the owner out.
**Spec for dev:** migration `20261023120000_widget_keys.sql` (table `widget_keys`, functions `create_widget_key`, `revoke_widget_keys`, `widget_action`; reviewed by Opus). iPhone: a patch to `expo-widgets` (`patches/expo-widgets+57.0.27.patch`, applied by `patch-package` on install) lets a button make one server call; re-check it on every `expo-widgets` upgrade. Android: the button runs in the app's background code and calls the same function. After a save the widget updates itself at once; the health score and the part pictures refresh the next time the app opens.
**Open:** the key is not revoked on the server at sign-out (the phone has already lost the session); the next sign-in replaces it.

### Q116: Release-readiness pass: what is by design, what changed (founder: "go auto", 2026-10-29)
**Decision:** (1) Home's "this month" card is for the **selected car**; the Expenses tab is **all cars** (that is why the totals differ). No change. (2) The reminder interval in the add-record form is the service type's default unless the owner's previous record for that part set its own; the part page shows the owner's own interval. No change. (3) Count wording no longer uses plurals ("Cars: 2", "Maintenance records: 5", "Records removed from this history: 1"), so it reads right in Arabic and English for any number. (4) Expenses list dates follow the app language. (5) Account deletion also removes profile photos. (6) New migration file `20261029090000_release_hardening_2.sql` (written, **not pushed yet**): only owner / admin / support admins can open users' emails and records; a password change cancels widget keys; per-account row caps (25 cars, 10,000 records, 10,000 expenses); four indexes.
**Why:** pre-production security review and simulator QA (`docs/RELEASE-READINESS.md`).
**Open:** pushing the migration to the live database waits for the founder's yes; Android, iPhone and Huawei real-phone checks; store steps.

### Q117: Subscription plans: a plan is limits plus switches in the database (founder, 2026-10-30)
**Decision:** Up to 3 plans, edited in the dashboard. Each holds numeric limits (cars, records, voice per day, scans per day) and on/off features (receipt photos, share history, export, widgets). One plan is the default for everyone; until payments exist that is Pro, so nobody is limited. Placeholder Basic numbers are to be set by the founder. No prices anywhere yet (consistent with Q-no-prices). At a limit the app shows a sheet with a "See plans" screen and "Upgrades open soon".
**Payments:** Paymob cannot be the in-app method (Apple 3.1.1 / Google billing). Later: Apple and Google billing for mobile (via a service like RevenueCat) writing `user_plans`; Paymob for web checkout and Connect. Egyptian cards on store billing must be tested.
**Spec for dev:** migration `20261030090000_plans.sql` (written, **not pushed yet**); app `src/lib/entitlements.ts`, `src/app/plans.tsx`; dashboard `plans` page.
**Open:** founder sets the real Basic limits; Arabic wording of the plan strings needs review.

### Q118: Store listings: Arabic stays the default language, English is added as a translation (founder, 2026-10-30)
**Decision:** On Google Play, the App Store and Huawei AppGallery the default (primary) listing language is Arabic, with English added as a translation. A phone set to English shows the English listing automatically; other languages show the Arabic one. (English-as-default was considered the same day and dropped.)
**Spec for dev:** texts in `docs/store/listing-text.md`. The English listing must be added in each console, or English phones see the Arabic text.

### Q119: Odometer page: simple and light, number + swipe meter + camera (founder, 2026-11-02)
**Decision:** The update-odometer page keeps only: the reading in big digits (tap to type), the swipe meter in the middle fading out at both sides, the round camera button right under it, a small "last reading" line, and Save at the bottom. The dial and the "+N km" chip are removed. A reading lower than the last one still disables Save with the red line (unchanged). Supersedes the dial layout of Q108 and the layout part of Q53/Q71 (ruler, three input ways, haptics stay).
**Why:** the founder wanted it minimal and light.
**Spec for dev:** `src/app/update-odometer.tsx` (the `EdgeFade` helper draws a page-coloured gradient over each end with `react-native-svg`); `components/OdometerDial.tsx` deleted. Known limit: a very fast flick can outrun the ruler's redraw for a moment (the number stays right).

### Q120: Legal and business pages are data, edited in the dashboard (founder, 2026-11-02)
**Decision:** Privacy, Terms, Support, Delete-account and About are rows of `site_pages` (Arabic + English). The dashboard edits them; the website and the app both read them. The app shows them in its own screen `src/app/page/[slug].tsx` (cached for offline) instead of opening the browser. Slugs are fixed (the stores link to some); rows can be edited and hidden, not added or deleted. Reading is public; only owner, admin and content can write; edits are logged.
**Why:** the text must change without a code release, and the app had no About page.
**Spec for dev:** migration `20261102090000_site_pages.sql`; text format parsed by `src/lib/pageText.ts` (app) and `bestim-landing/src/lib/pages.ts` (site, same parser); dashboard `/dashboard/pages`. Trap met: the public (anon) role may not call `can_edit_catalog()`, so its read policy cannot use it.
**Open:** About wording is a draft for the founder; the privacy/terms text still describes guest mode (see PROGRESS).

### Q121: Subscription experience revamp: one journey, admin controls every feature (founder, 2026-11-03)
**Decision:** The founder picked a mix of three designs (from the "Plans Lab" artifact). (1) **My plan** (Account → My plan): usage bar, one card per plan with the popular one highlighted, compare table. (2) **Plan pages**: one plan per screen, swipe between them (`/plan`). (3) **Locked features** show a lock with the plan name (Account → Export, Share). Tapping one opens a sheet: "This is a Pro feature", what else Pro gives, the price, and **Subscribe now to unlock**; hitting a limit opens the same sheet. (4) **First login**: a one-time welcome (`/welcome`) that swipes through the plans, then a slim plan strip on Home (plan, cars used, Upgrade, or "trial · N days left"). (5) **Admin** gets one matrix page: every plan's name, description, price, trial days, visible, most-popular, default, plus every limit and switch per plan, plus per-feature lock rules (show locked or hide, with an Arabic and English message). (6) **Website** gets three plan cards that read the same table.
**Prices and payments:** prices are empty until the founder sets them; an empty paid price shows "Coming soon" in the app and on the site, price 0 is "Free". There is no payment provider yet, so Subscribe saves the user's interest (`plan_interest`) and says subscriptions open soon; a trial (a plan's `trial_days` above 0, once per account, via `start_trial()`) really starts. The website rule "no prices or plans" (2026-10-02) is replaced by: plan cards are allowed, no other prices.
**Proposed features** (yearly insights, custom reminders, verified sale report, family garage, priority support) are switches only: saved by the dashboard, ignored by the app and website until each is built.
**Spec for dev:** migration `20261103090000_plans_v2.sql` (plans: `is_popular`, `price_monthly`, `price_yearly`, `trial_days`; tables `feature_locks`, `plan_interest`; `start_trial()`; anon can read active plans). App: `src/lib/entitlements.ts`, `src/components/PlanPager.tsx`, `PlanStrip.tsx`, `LockChip.tsx`, `src/app/{plans,plan,welcome,upgrade}.tsx`. Dashboard: `/dashboard/plans` matrix + `savePlans`. Website: `src/components/sections/Plans.tsx`, `src/lib/plans.ts`.
**Open:** the migration was applied by the founder on 2026-11-03 and verified with the public key. Today everyone is on the default plan (Pro), so nobody sees a lock until the default is changed to Basic or a user is put on Basic. Prices, trial length (14 days is a suggestion) and the Subscribe action need the founder's decision.

### Q122 — Update odometer page, layout B (founder, 2026-11-03)
**Decision:** the page was too empty, so: one white card holding the new reading, a "+N since last update" tag and the swipe meter; under it three facts (distance since the last update, daily average over the last 90 days, distance to the next service, "Due now" when a part is late); the camera is a round button beside Save at the bottom. Supersedes the Q71 layout (meter + number + camera under it).
**Spec for dev:** `src/app/update-odometer.tsx`, facts in `src/lib/odometerFacts.ts` (checked by `odometerFacts.check.ts`), strings `odometer.facts.*`. No database change; facts are hidden for a car's first reading (nothing to compare against).


### Q123 — App polish pass: slim bar, same-colour gradients (founder, 2026-11-03)
**Decision:** the green header was ~160pt of flat colour holding one word, so: the bar is one row (back button + title, 24pt title that shrinks to fit), 100pt instead of 160pt; pages with a sub-line or tabs keep a taller bar. Gradients are one hue at two opacities only (green panel lighter/darker, mint, a faint lime glow at ≤ 22%), never a second colour. Empty, loading and error pages use one shared look instead of bare text.
**Spec for dev:** `src/components/ui/Sheen.tsx` (SVG gradient, no expo-linear-gradient so no native change), `src/components/HeroBlock.tsx`, `src/components/EmptyState.tsx` (`EmptyState`, `LoadingState`), bar in `AppBarOverlay.tsx` + `rowHeight()` in `lib/appBar.ts`. `Header` is a spacer that does NOT include the status-bar inset, so screens still need the top safe area once. A fit-to-contents sheet cannot size a ScrollView (switch-vehicle scrolls only past 4 cars).
**Not verified:** English/LTR pass, iPhone SE size (no SE simulator installed), dark theme, Android.

### Q124 — Depth + component system pass, round two (founder, 2026-11-03)
**Decision:** every page now sits on a faint same-hue gradient (`Backdrop`: teal tint from the top, a lime glow in the corner; dark = a white lift + teal glow) and every card has the same look (`Card`: hairline edge, contact shadow + soft lift, a faint shade). One set of parts replaces the hand-made cards: `Card`, `IconTile`, `Section` (title + "View all"), `Chip`, `FooterBar` (pinned action area), `Button` (56pt, pressed and disabled states, `ghost`, `sm`), `Field` (focus ring), `Toggle`, `Choice`, `Item`/`Group`. Radii 12 / 16 / 18 (rows) / 28 (big cards); page gutter 24; 12 inside groups, 24 between sections. The odometer page is the quality bar: the swipe ruler sits in a recessed window (clean rounded ends, no edge fade), plus a −10/−1/+1/+10 fine-tune row (press and hold repeats), a recent-readings chart, and the three facts in one card; Save + camera pinned in a `FooterBar`. Cars, car overview and "what to add" tiles use side-by-side `flex-1` cards (a `%` width leaves the grid inset).
**Spec for dev:** `src/components/ui/*` (new: Backdrop, Card, IconTile, Section, Chip, FooterBar; `Metric.tsx` deleted), `src/components/OdometerExtras.tsx` (Nudge, Trend). `Card flat` drops the shade for opaque pictures. The part page is `fullScreenModal` (it draws its own header); update-odometer, edit-vehicle and car-360 (opened from the car page, a transparent modal) are `fullScreenModal` too; a native modal hides the root green bar, so they draw their own (`LocalBar` in `ui/Header`, listed in `LOCAL_BAR`) and pad the pinned footer with the hook-based bottom inset. Plural keys (`_one/_two/_few/_other`) now exist for the two "days ago" lines; the parity check needs the same keys in both languages. A new simulator device needs the founder's one-time access grant before it can be tapped.
**Verified:** iPhone 16, Arabic light (Home, Cars, car pages, part, Expenses, Account, Plans, capture, switch sheet), English light, dark (Account, Cars, Home, Expenses). **Not verified:** iPhone SE size (device "Bestim SE" created, not driven), login/register/onboarding screens, Android.


### Q125 — First-run clarity (founder feedback, 2026-11-03)
**Problem:** a PM friend tried the app: "it's cool but I don't get what it does". Causes found: only 3 skippable slides explain it; the splash line ("Take care of your car. And go.") is abstract and differs from the website; after sign-up comes a car form, a pricing tour, then a blocking odometer chore; the centre + button has no hint; Home never mentions voice, reminders or history until data exists.
**Decision:** (1) **One promise everywhere**, identical to the website hero: "Log maintenance by voice. Keep a history you can trust." Used on the splash, the login card, the store short description and the website. The old tagline is **dropped** (abstract; two lines saying different things is what confused people). (2) A new **slide 1 "what Bestim is"** with four pillars; the three existing slides (voice, reminders, history) stay as slides 2-4. (3) Home shows a **"Start in 3 steps" card** until the first record exists, and Home's title follows the state: no reading / reading but no records / has records (unchanged). (4) A **one-time coach mark** points at the + button the first time Home shows "reading but no records", and the + button keeps its visible label (`tabs.capture`: Log / سجّل). (5) The voice screen shows three **"try saying" examples**. (6) An empty "Today's priority" shows a clearly marked **example** reminder. (7) The **plan tour (/welcome) moves to after the first saved record**, not right after sign-up: when the user first lands back on Home after saving their first record (record count 0 to 1; wait until the save sheet is closed, show once). Existing users with at least one record who never saw it get it once on the next Home open. Until then the slim plan strip on Home is enough. The blocking "add your odometer" popup is replaced by step 2 of the card (the odometer stays optional until the first record, as the current "add it later" text already says).
**Why:** the user must see the point of the app (say it, it is saved, you are reminded, you can share it) before being asked for anything, and be asked for pricing only after they got value.
**Spec for dev:** strings below replace or add to `splash.tagline` (rename the key to `splash.promise` and use two lines), `onboarding.intro.what.*` (new), `home.start.*` (new), `home.title*` (new), `home.coach.*` (new), `capture.voice.try*` (new), `home.example.*` (new); the login card and website footer/hero use the same promise strings (website hero already matches, keep). Tone: slides, card and coach use Egyptian wording like the existing slides; the promise stays in the website's plain Arabic so it is word for word the same everywhere. State logic: (a) no car odometer reading yet, (b) reading exists and zero records, (c) at least one record.

| key | en | ar |
|---|---|---|
| splash.promise (line 1 / line 2) | Log maintenance by voice. / Keep a history you can trust. | سجّل صيانة سيارتك بصوتك. / واحتفظ بتاريخ يستحق الثقة. |
| store.short (Play/App Store, one line) | Log car maintenance by voice. Keep a history you can trust. | سجّل صيانة سيارتك بصوتك. واحتفظ بتاريخ يستحق الثقة. |
| onboarding.intro.what.title | Your car's logbook,\nthat writes itself. | دفتر عربيتك،\nبيتكتب لوحده. |
| onboarding.intro.what.body | Tell Bestim what you did to your car. It keeps the history, reminders and costs for you. | قول لبستيم عملت إيه في عربيتك، وهو يحتفظ بالسجل والمواعيد والمصاريف. |
| onboarding.intro.what.pillar.say | Say it | قولها بصوتك |
| onboarding.intro.what.pillar.reminders | Reminders | تذكيرات |
| onboarding.intro.what.pillar.expenses | Expenses | مصاريف |
| onboarding.intro.what.pillar.share | Share when you sell | شاركها وقت البيع |
| home.start.title | Start in 3 steps | ابدأ في 3 خطوات |
| home.start.step1 | Add your car | أضف عربيتك |
| home.start.step2 | Enter the odometer | اكتب قراءة العداد |
| home.start.step3 | Say your first service | قول أول صيانة |
| home.start.example | “Changed the oil at 125,000 for 1,200” | «غيّرت الزيت عند 125,000 بـ 1,200» |
| home.titleNoReading (a) | Enter your odometer to begin | اكتب قراءة العداد وابدأ |
| home.titleNoRecords (b) | Now say your first service | دلوقتي قول أول صيانة |
| home.title (c, existing) | Ready for the next step? | جاهز للخطوة القادمة؟ |
| home.coach | Tap here and say what you did | اضغط هنا وقول عملت إيه في عربيتك |
| capture.voice.tryTitle | Try saying | جرّب تقول |
| capture.voice.try1 | “Changed the oil at 125,000 for 1,200” | «غيّرت الزيت عند 125,000 بـ 1,200» |
| capture.voice.try2 | “Filled up 30 litres for 450” | «موّلت بنزين 30 لتر بـ 450» |
| capture.voice.try3 | “New front brake pads, 2,500” | «غيّرت تيل الفرامل الأمامي بـ 2,500» |
| home.example.badge | Example | مثال |
| home.example.title | Oil change | تغيير الزيت |
| home.example.sub | In 800 km. We'll remind you before it's due. | بعد 800 كم. هنفكّرك قبل الميعاد. |
| home.example.note | Your real reminders appear after your first service. | تذكيراتك الحقيقية بتظهر بعد أول صيانة تسجّلها. |

**Open:** the founder to confirm the Arabic wording by ear; the old splash tagline is removed from the app (the website footer line "Your car's history, trusted and effortless." is unchanged); check that the 2,500 brake-pad example is understood by the voice function (`process-voice-log`) before shipping.

**Built (2026-11-03), where it differs from the plan above:** the + button has no always-visible label (the one-time pointer above it is the explanation; the lime button keeps its accessibility label "Log"); the "add your odometer" sheet that opens when you tap + without a reading is kept as a safety net (records still need a reading), and the Home card now offers the same step earlier. The plan tour opens once, as soon as the car has its first record. Intro now has 4 slides; the splash/login line is `splash.promise` on two lines.

### Q126 — Compact top bar and dark icon tiles (founder feedback, 2026-11-03)
**Decision:** every tab has the same green bar: title on one side, the notifications bell (unread dot) on the other, about 127pt on an iPhone 16 (15%), no extras in it. The month/year switch and "+" (Expenses) and the car summary (Cars) moved into the page. Home's green block is shorter (car photo 100pt, no empty dots row, slimmer reading card: about 44% of the screen, was 48%). In dark, icon tiles no longer get the white sheen (it turned them grey); they are the tone colour with a hairline edge in the icon colour, and the neutral tile is a faint white lift instead of a hole darker than its card.
**Spec for dev:** `ui/BellButton`, `ui/IconTile` (dark branch), tab screens pass `right={<BellButton />}`; `GetStarted`, `lib/firstRun.ts` (Q125).

### Q127 — First-run spotlight tour replaces the "Start in 3 steps" card (founder, 2026-11-03)
**Decision:** the founder chose "Idea 4" from the onboarding concepts: instead of a card, a **spotlight tour on the real Home**, shown once on the first open of Home for a car that has no records yet. Welcome card ("Take a 30-second tour", Start / Skip), then four stops that light up the real thing and dim the rest: the odometer card, "Today's priority", the Expenses tab, the green + button. Last stop's button ("Say my first record") ends the tour and opens the capture chooser; "Not now" ends it. Skip is available throughout. It never repeats (`settings.tourSeen`).
**Replaces in Q125:** point (3) (the "Start in 3 steps" card and state-specific Home titles; Home keeps `home.title`) and point (4) (the one-time coach mark above +; its `home.coach` key and `coachSeen` setting are gone). The rest of Q125 stands (promise line, intro slides, voice examples, example reminder, plan tour after the first record).
**Not done:** the concept's "sample car before sign-up" and the tour's tap-the-mic simulation (the real capture screen is the practice). The Home layout choice is still open; the tour measures the real screen so it works with any layout.
**Spec for dev:** `lib/tour.ts` (target registry, `useTourTarget`), `components/Tour.tsx` (overlay, rendered in `(tabs)/_layout.tsx`), targets set in `(tabs)/index.tsx` and `TabBar.tsx`; strings `tour.*`.

### Q128 — Car pill header on every tab (founder, 2026-11-03)
**Decision:** the founder chose "header option 3": the green top bar is gone from the four tabs. Every tab starts with a **car pill** (small car picture, "Toyota Hilux · 2023", a chevron when there are 2+ cars; tapping it opens the existing car switcher) and the **bell**, then the page title large. Home keeps its green hero with the pill and bell floating on it (the greeting line is dropped, the title stays). Expenses, Cars and Account sit on the light page with a white pill and bell. Sub-pages keep the green bar.
**Every tab follows the pill:** Home, Expenses (now filtered to that car: it used to total all cars), Account. Cars still lists every car (the pill shows which one is current). No "All cars" choice for now.
**Replaces in Q126:** the compact green bar with a bell on every tab. **Also added:** Account > "Replay the tour" shows the Q127 tour again on Home.
**Spec for dev:** `components/CarPill.tsx`, `components/TabHeader.tsx`, `BellButton tone="paper"`, `(tabs)/index.tsx` hero row, `(tabs)/expenses.tsx` car filter; strings `account.tour`, `account.tourSub`.

### Q129 — "All cars" in the Expenses pill; Account has no pill or title (founder, 2026-11-03)
- On Expenses only, with two or more cars, the pill's picker has an "All cars" row on top (totals every car together; the fuel card, which is per car, is hidden). The choice is a separate flag (`expensesAll`), so Home, the + button and new records keep using the single car picked. Picking a car from the sheet turns "All cars" off. Replaces the "not added" part of Q128.
- Account no longer shows the car pill or the big title, only the bell (the page is about the person, not a car).

### Q130 — Account starts with a driver-licence card, one look per plan (founder, 2026-11-03)
- Account has no bell or title; the first thing is a driver-licence style card (`components/LicenceCard.tsx`): square photo, name, email, member since, the plan in a "class" box, a chip for each car's plate (up to 3, then "+N"), a Bestim ID taken from the account id, a small seal. The Notifications settings row stays in Preferences.
- Look follows the plan: Basic = light card (dark in dark mode), Pro = dark green with lime, Max = lime foil. Any unknown plan uses the Basic look.
- A corner **Edit** button opens `account/edit`: name and photo (email is shown, not editable, since changing it goes through sign-in). The old "Change photo" row on the card is gone.
- Design: the "Account page" boards in the layout-concepts artifact.

### Q131 — Final production check (founder, 2026-11-04)
- Founder asked for a last check that the app is production-ready and free of the usual "vibe-coded" problems. Result and the full founder checklist: `RELEASE-READINESS.md` (Round 3).
- **Crash reporting: Sentry, free plan** (founder: "if sentry is free I want to add it"). On only when `EXPO_PUBLIC_SENTRY_DSN` is set; no personal data (emails and URL queries masked, no screenshots or replays). Needs the founder's Sentry account; store privacy forms say "crash logs".
- **Database fixes are written as a migration file only, not pushed** (founder: "Write the fixes, don't push"). Untested (no Docker here): test after the push, list in `RELEASE-READINESS.md`.
- Edge functions: caller is checked before the upload is read; a missing `content-length` stays allowed (refusing it could reject real phones).
- Plural rules: i18next needs `Intl.PluralRules`, which Hermes lacks, so the app polyfills it (`@formatjs/intl-pluralrules`, Arabic and English). Arabic needs all six forms; `locales.check.ts` enforces it.
- Left as is on purpose: `review-all` saves (it removes saved cards, so a retry cannot duplicate), `expo-web-browser` / `react-native-web` / `react-dom` (not used directly but cheap, owned by Expo tooling), the 64 unused locale keys.


### Q132 — Team tracker, Claude connector and store fixes (founder, 2026-11-12)
- **Connector:** until the new builds are live in all three stores (Site URL must stay `bestim://`), admins connect Claude with a **personal key** (Plan A): made on Team > Connect, shown once, only the hash stored, revocable, 300 calls an hour, stops working when its owner stops being an admin. It runs the same `team_*` functions as that admin through `team_mcp()` (migration `20261112130000_team_keys.sql`) and the Edge Function `team-mcp`. The sign-in-button version (Plan B, Supabase OAuth server) replaces it once the Site URL can move to the website.
- **Huawei rejection (3 privacy errors):** consent is now an unticked checkbox the user ticks (blocks Create account and Google/Apple buttons); privacy label filled in the console; China mainland removed from the regions so no Chinese privacy text is needed.
- **Apple 2.1 Information Needed:** answered with notes, demo account and a screen recording on a real iPhone (`docs/store/app-store-review-notes.md`); new build 5 replaces build 4 under version 1.0.0.
- **Dashboard and website** pushed to production (PR 3, bestimconnect/Bestim-landing-page) with the plan cards and database-driven legal pages.

### Q133 — App redesign direction (founder, 2026-11-19)
- **Look:** calm and flat (grey canvas, soft white tiles, big thin numbers, floating nav pill + round voice button), no gradients. Keep the current lime/green palette (founder compared it with the Foundations amber/navy and chose lime). Car renders from `Car Types/` are the hero image.
- **Structure:** 3 tabs (Car, Timeline, Money), voice button on every screen, account behind the avatar, no Cars tab. Reminders become the Timeline tab; maintenance plans are folded into Timeline items.
- **Log:** voice sheet, manual sheet and a saved confirmation replace the chooser and the 3-step manual flow.
- **First release (v1) ideas:** trust level on every record, predicted reminders, part-life bars, receipt photo on a log, buyer link that opens on the web, weekly odometer nudge. The buyer link shows history and score only, no prices or owner contact.
- **Later:** workshop sign-off, licence scan, shared garage, widget/shortcut, monthly recap, Egypt-specific reminders (see `docs/IDEAS.md`).
- Design order after Home: first run + add car, log sheets, Timeline, passport. Plan page: https://claude.ai/artifact/MqRqnN4oh7DsVgjjM3bK74 (private artifact). Screens are in Figma file `69ivy8SOlNYxeSTUxM00Km`, page "03 · Flows".

### Q140 — Plus fan and Garage tab (founder, 2026-11-22)
- The round button is now a **+** that fans out two buttons: voice (mic) and manual (pencil, the `/capture` sheet). Both keep the "first reading" prompt.
- The nav has **4 tabs**: Home, Timeline, Money, Garage (the Cars list). This overrides Q133's "3 tabs, no Cars tab".

### Q141 — Soft depth and tint (founder, 2026-11-23)
- The app felt flat. Tiles now have a hairline plus a two-layer soft shadow (`shadows.ring`), the page is a touch darker (`#EBEBE8`) and cards pure white, and key Home tiles take a soft tint (oil: green/amber/rose by state, next service amber when due soon). No gradients. The + fan opens on a circular arc; nav tabs resize with a spring.

### Q142 — Calm nav motion, visible nav edge (founder, 2026-11-23)
- The nav tabs and the + menu no longer bounce: short, soft fades and a small drift only.
- The nav pill has a soft shadow all around so its edge stays visible over white cards.

### Q143 — The car card grows into the car page (founder, 2026-11-23)
- Opening a car: the card grows to full screen while the car moves to its place without fading. Back runs the same animation in reverse. Replaces the Q108 flight and page fade.
- The animation lives inside the car page (`components/CarFlight`), because that page is a native layer that covers anything drawn outside it.
- On the car page, back is at the start of the row: top right in Arabic, top left in English.

### Q144 — Flow 11 scope (PM decision, 2026-11-23)
- **Alerts read state stays on the phone** (persisted, so alerts no longer vanish, #14). Alerts are made on the phone by local reminders, so there is no server list to sync. Move it to the database only when server push exists (Phase 6). List is now New (unread) then Earlier (read), as designed.
- **"All records" = the Timeline tab** (Done filter), reached from the bottom nav. `/history` stays as an alias for old links. No new screen.
- **"Pick a part" search** over the 2,047-part catalog is built once, as the Flow 12 "Search a part" screen on the Flow 14 local catalog, not twice.
- Fixed colours on the scanner and lime icons are kept (camera overlay and text-on-lime are allowed by the colour rules).

### Q145 — Flow 12 scope and where Services lives (PM decision, 2026-11-23)
- **Services is a pushed page `/services`, not a fifth tab** (the nav already has four tabs and the voice button). Entry: a "Services" chip under the Timeline segments. It has two views: Tracked (by system, health %, km left, tick bar, from `tracked_health`) and Visits (filter by specialist, or by a searched part).
- **The 5-step add flow is not built twice.** Flow 14 replaces it with the one ladder (job + total + Save, then details, then another job). Flow 12 builds the screens both flows share: Visit details, Search a part (`search_catalog`, online) and Browse all parts. The picker's action is the caller's (`usePartSearch.onPick`): Services filters visits to it, Flow 14 starts a record with it.
- "Mark done" / "Log this" / the fan Manual button keep opening the old form until Flow 14 repoints them.
- Client "Due soon" now also triggers at 30% health or less, matching the server's `item_health`. Car health stays the plain average in the client until the ring uses `car_health` (weighted, open question for Ahmed).

### Q146 — Flow 14 manual entry defaults (PM decision, 2026-11-23; Ahmed to confirm)
- **A record with only a total cost is valid.** Stored as labor 0 (save_visit needs one labor line per job) plus one "other" line holding the total.
- **Default specialist = the job's `specialist_key` from the catalog; suggested items = `job_types.suggested_items`.** A picked part with no job becomes a custom job with specialist "other". Both stay editable. Ahmed can change the catalog values later.
- **One ladder replaces Manual (flow 4) and the 5 steps (flow 12):** find, quick form (job + total + Save), Add details, Add another job. Fuel and other running costs stay on the old form, linked from the start screen.
- **Catalog on the phone** (`lib/catalog.ts`): refetched only when `catalog_meta.version` changes (migration `20261123090000_catalog_version.sql`, applied by the founder); weekly fallback if the version can't be read.
- Not yet: voice on the shared draft (needs `process-voice-log` redeploy); save_visit has no idempotency key.

### Q147 — Admin push notifications (PM decision, 2026-11-23)
- **Admin dashboard → Notifications** (owner/admin only): Arabic title and text required, English optional (English-language users fall back to Arabic), audience = all users (confirm box shows the user count) or selected users (search by name or email, up to 500).
- **Every message is also saved** (`announcements`) and shown in the app's Notifications bell, so users with phone alerts off still see it. Sent through Expo's push service from a dashboard server action (no new edge function). Users who turned notifications off get no phone alert.
- Tokens live in `push_tokens` (registered after the OS permission is granted, removed on sign-out, deleted when Expo reports the app is gone). Each send is written to the admin log (`send_push`).
- Needs: migration `20261124090000_push.sql`; APNs key uploaded to EAS and a build WITHOUT `PERSONAL_TEAM`; Android needs Firebase `google-services.json` + FCM v1 key (not set up).

### Q148 — Push: tap action and delivery check (PM decision, 2026-11-23)
- Each admin message carries an action: **info only** (default, a tap just opens the bell), **open a screen** (fixed list: Home, Services, Money, Garage, Notifications, Upgrade) or **open an https link** (browser). Same action in the bell copy.
- "Sent 1 / failed 0" only means Expo accepted the message. The dashboard history now has **Check delivery**, which reads Expo's receipts (Apple/Google result, ~15 min later) and shows the real error. Messages are sent with high priority. Migration `20261125090000_push_actions.sql`.
- A closed app getting nothing is normally the Apple push key missing in EAS (`eas credentials`), not code.

### Q149 — Record book v2: 24-hour edit rule on visits (PM decision, 2026-12-02)
- **Keep it as with logs (option a):** a visit can be changed freely for 24 hours; after that a short reason is asked, a `visit_corrections` row keeps the before and after, and the record shows "corrected". Same for every car, shared or not.
- **Why:** Already decided by the founder (Q99); moving to visits changes where the record lives, not the rule. A rule only for shared cars would let someone tidy the history just before sharing.

### Q150 — Record book v2: car health score (PM decision, 2026-12-02; Ahmed to confirm)
- **Build with the weighted score (option a):** brakes and tyres count double, as in spec 2.8 and the server's `car_health`. `health.ts carHealth` becomes the weighted average; scores shift a little once at the update.
- **Why:** One number everywhere (app, Services, future server reminders) and it follows the spec; safety parts should pull the score down more than wipers do.
- Ahmed to confirm: "Should brakes and tyres count double in the car's health score (spec), or should every part count the same (today's app)?"

### Q151 — Record book v2: when we ask to turn on reminders (PM decision, 2026-12-02)
- **After the first saved service record, however it was added (option a):** voice, the one form, or "Mark done". Not after a cost-only save (fuel, other costs) and not from the widget (no screen). Still asked once only, "Later" never re-asks (Q39 unchanged).
- **Why:** This is Q39's rule ("after the first log the user ever saves"), which the quick-add sheet narrowed by accident (BUG-027). A service record is when "we'll remind you" makes sense; a fuel receipt isn't.

### Q152 — Record book v2: several services in one voice recording (PM decision, 2026-12-02)
- **One visit per car and date (option a):** cards for the same car and the same date become one visit with several jobs and one total. If the cards name different workshops, each workshop gets its own visit.
- **Why:** One trip to the workshop is one record, which is how the manual form already records it; splitting by workshop keeps two separate trips on the same day apart.

### Q153 — Record book v2: how long old app versions keep working (PM decision, 2026-12-02)
- **Option b:** the copying trigger stays for 60 days after the new version is on both stores. From release day the new app's version is what we ask for: an in-app "please update" prompt (dismissible) shows for old versions during the 60 days; after day 60 the prompt can't be dismissed, then the cleanup migration runs.
- **Why:** 60 days covers most automatic updates, and an old version silently missing records (or a received car's history) is worse for trust than one update screen. Keeping two record books forever doubles every future change.
- Not yet: the "minimum version" check and prompt need building before release day; the 60 days start from the store release date.

### Q154 — Record book v2: what a buyer gets from a shared car (PM decision, 2026-12-02)
- **Copied:** visits, jobs, workshop names, part names, brands and part numbers, corrections, tracked parts and their intervals (costs only if the seller included them).
- **Not copied:** workshop phone numbers and receipt photos.
- **Why:** The buyer needs to see what was done and where; the seller's contacts and private files stay theirs. Photos were already left out in v1 (Q44).

### Q155 — Record book v2: "records removed" with soft delete (PM decision, 2026-12-02)
- **Count it, take it back on restore:** deleting a visit older than one day adds 1 to the car's "records removed"; restoring it within the 30 days takes the 1 back off. A visit deleted in its first day is not counted (Q100).
- **Why:** The count is there so a shared history is honest about removals (Q100); a record that came back was never really removed.

### Q156 — Record book v2: old service types with no tracked catalog job (PM decision, 2026-12-02; Ahmed to confirm)
- **Option a:** add Brake Inspection, Coolant Check, AC Service and Transmission Check to the catalog as tracked jobs, and mark Battery Check, Wheel Alignment, Full Inspection and Brake Disc as tracked, each with the v1 interval as its default. The map then points the old types at these jobs.
- **Why:** Users who had these reminders in v1 should not silently lose them in the move. Mapping to a "nearest" job would put the wrong name on their records.
- Ahmed to confirm: "Are v1's intervals right for these 8 jobs (Brake Inspection, Coolant Check, AC Service, Transmission Check, Battery Check, Wheel Alignment, Full Inspection, Brake Disc), and should they remind at all?" He can change them in the catalog later.

### Q157 — Record book v2: same service logged twice on the same day (PM decision, 2026-12-02)
- **Option a, in Phase 3:** before saving, a soft question "You already logged {job} today for this car. Save again?" with Save / Cancel. Never blocked (a second oil change the same day can be real). Not part of this move.
- **Why:** Catches the accidental double save seen in BUG-006 without stopping real records. The widget already allows one "Mark done" per service per day (Q115), unchanged.

### Q158 — Fuel fill-up with a higher km raises the car's reading (PM decision, 2026-12-03; NEW-17)
- **Not intended; fix it.** Saving a fuel fill-up whose km is higher than the car's latest reading raises the reading to it, like a visit does. Up only: a lower km never lowers the car (Q101), and other costs keep no km.
- **Why:** The km typed at the pump is the freshest reading the user has; Home showing an older number looks broken and delays km reminders.
- **Spec for dev:** a trigger on `expenses` (fuel rows with a reading) in the database, so the form, voice "save all" and older app builds all get it.

### Q159 — Voice transcript and photos on a voice visit (PM decision, 2026-12-03; NEW-19)
- **Transcript: drop it.** No `visits.voice_transcript`. In v1 it was never shown, edited, exported or shared (Q19, Q42, Q44); it only cost storage and privacy. Old v1 logs keep theirs.
- **Photos: keep them all.** When several voice cards become one visit, every receipt photo the user added is saved on that visit, and the visit page shows each one.
- **Why:** A receipt the user took the trouble to attach must not disappear; a transcript nobody can see has no user value.

### Q160 — "Predict" and "remind me before" reset once after the record book move (PM decision, 2026-12-03; NEW-21)
- **Accept the one-time reset; no migration.** These two settings live only on the phone, change only how the Timeline estimates weeks (reminders don't use them), and fall back to the defaults (predict on, 500 km). Few users changed them, and mapping old service types to tracked parts on each phone costs more than setting them again.
- **Why:** Smallest change with no real loss; the user can set them again from the part's sheet.

### Q161 — Language screen reacts to the pick at once (PM decision, 2026-12-04; UX #1, #159, #2, SC-01)
- **Decision:** The moment a language card is tapped, the screen's title, sub-line and Continue button switch to that language (the app language itself still changes on Continue). The preselected card stays the phone's language.
- **Why:** An Arabic reader who taps "العربية" must see Arabic straight away as proof the tap worked; preselecting by region adds logic for no gain when Arabic phones already get Arabic.

### Q162 — Intro slides: three slides, Start goes to Create account (PM decision, 2026-12-04; UX #5, #6, #7, #8, #160, #161)
- **Decision:** The intro stays at three slides (this updates Q125's "4 slides"). "ابدأ" opens Create account; "تخطّي" and "عندي حساب" open Sign in (adjusts Q104, which ended every path on Sign in). Skip is hidden on the last slide (Q104). Page dots run right to left in Arabic. Slide 2's bars use the app's colour rule (green = fine, amber = soon, red = due) with one word under each; slide 3's grey placeholder bars become two real lines (e.g. "12 سجل صيانة", "آخر تحديث للعداد").
- **Why:** A new person who taps Start expects to start, not to be asked for an account they don't have. The slides must look finished and explain themselves.

### Q163 — One voice: Egyptian Arabic on every app screen (PM decision, 2026-12-04; UX #12, #24, #28, #45, #90, #106, SC-38.d)
- **Decision:** Every app screen, sheet and toast uses the same short Egyptian wording as the slides ("معندكش حساب؟ اعمل حساب", "اتحفظ", "إمبارح", "اكتب بدل كده"). Inside Arabic text the brand is written "بستيم", never "Bestim". Legal pages and the promise line (Q125) stay as they are.
- **Why:** The switch from Egyptian slides to formal sign-in and edit sheets feels like two different apps. BRAND.md asks for friendly and plain.

### Q164 — One name for each thing (PM decision, 2026-12-04; UX #30, #38, #49, #70, #73, #100, #114, SC-47.b, SC-51)
- **Decision:** Garage = "الجراج" everywhere (no "الكراج" or "سياراتي"). Inbox = "الإشعارات"; its settings page = "إعدادات الإشعارات". Labels say "سيارة". VIN = "رقم الشاسيه (VIN)" everywhere, export included. In Arabic the car's make and model show in Arabic ("هيونداي إلنترا") on every screen. A menu row has the same name as the page it opens. Skip is "تخطّي" everywhere. A job has one name (the catalog name) in shortcuts, search and history; the two parts both called "Oil drain plug" get distinct names in the catalog.
- **Why:** Two names for one thing make people think they are two things.

### Q165 — Tab bar, menu and Services entry (PM decision, 2026-12-04; UX #21, #22, #26, #29, #79, C#16, DEC-4)
- **Decision:** Every tab shows a short label under its icon, and tabs keep a fixed width (no growing pill). The menu is a ☰ icon in the same corner on every tab's top row, replacing the avatar letter. A tab's own page has no back arrow. Services stays a separate page (Q145), opened from a full-width row under the القادم / تم switch that says what it holds ("الخدمات والقطع ›"); it is not added to Home.
- **Why:** New users could not guess the icons or find the menu, and a back arrow on a tab made them think they were inside something. Fixed tab widths stop taps from landing on the wrong tab.

### Q166 — Menu and settings: one row per setting (PM decision, 2026-12-04; UX #41, #42, #44, #46, #47, #48, #135, DEC-5)
- **Decision:** One row "المظهر واللغة". A "الباقة" row shows the current plan and opens Plans (the pill stays as decoration). "الوحدات" becomes plain text, not a card. Locked rows show a small "برو" tag (as Q121 already says). Appearance keeps only the two preview cards (no extra switch). Notification settings save the moment a toggle changes; the "احفظ تفضيلاتي" button goes.
- **Why:** Every other app applies toggles at once, and people left without saving and lost changes. Two controls for one choice and fake-tappable cards confuse.

### Q167 — Leaving a form with typed data asks first (PM decision, 2026-12-04; UX #33, #34, #108, #118, #128, C#12, C#18)
- **Decision:** Forms have one way back: the top arrow (the bottom "رجوع" goes). If anything was typed or found (voice results), back, X, swipe-down and Android back ask "تتجاهل التغييرات؟" (تجاهل / كمّل). Nothing typed = closes at once. No drafts are kept after the app is killed.
- **Why:** Silently losing typed data or found voice records breaks trust; drafts for a rare system kill are not worth the code.

### Q168 — Empty screens lead to the first action (PM decision, 2026-12-04; UX #25, #27, #62)
- **Decision:** On Home's empty card the mic starts voice and each chip (زيت / بنزين / فرامل) opens the manual form with that job picked. Timeline with nothing shows the same kind of empty card with one button. Expenses with nothing shows only its "أضف أول مصروف" button (the small + is hidden until there is a cost).
- **Why:** Q106 rule 4: an empty screen says what to do next. Things that look like buttons must act like buttons.

### Q169 — Adding and editing a car (PM decision, 2026-12-04; UX #52, #53, #57, #58, #95, #101)
- **Decision:** The brand search also finds models ("إلنترا ← هيونداي"). When the next list opens on its own, it ignores taps for a short moment so a stray tap can't pick. "تخطي" becomes "بعدين"; with no reading typed, step 2 shows one button only. After saving, the user lands on Home with "تمت إضافة سيارتك". Edit car can change make, model and year (not the reading, Q101). Delete in Edit car is red, as everywhere.
- **Why:** A wrong model picked by accident should not force delete and re-add, and a new car deserves a clear "done".

### Q170 — Odometer: one sheet from everywhere, and fixing a typo (PM decision, 2026-12-04; UX #81, #84, #85, DEC-3)
- **Decision:** Car details' "العداد" card opens the same update sheet as Home. Saving shows "اتحفظت القراءة". A reading typed by hand can be corrected from that sheet for 24 hours ("صحّح آخر قراءة"), to any value not below the highest reading on a saved record; after 24 hours Q101 stands (fix the record that set it).
- **Why:** A typo like an extra zero otherwise blocks every later record. 24 hours matches the record edit rule (Q99/Q149).

### Q171 — Money: one expense form for add and edit (PM decision, 2026-12-04; UX #74, #80, #87, #88, #89, #92, #113, #119, #120, DEC-2)
- **Decision:** One expense sheet everywhere (+ › يدوي › بنزين أو مصروف تاني, the Expenses +, tapping a cost). Categories: وقود / صيانة / قطع غيار / أخرى (car wash gone). Fuel shows litres, "فوّلت التانك للآخر" (on by default) and the reading; other categories show no reading. The reading box is empty with a label, never a grey number that looks saved. Tapping a cost opens it; delete moves inside the sheet (no trash on the card). The voice edit sheet stays until voice uses the shared form (Q146).
- **Why:** Three forms with different fields meant litres could only be added afterwards and readings looked saved when they weren't.

### Q172 — Record form details (PM decision, 2026-12-04; UX #71, #75, #78, #112, #133, C#19, C#20)
- **Decision:** Job shortcuts are real chips. "مين عمل الخدمة" keeps one "+ غيرهم" (no "أخرى"). The "تسجيل ذاتي" tag becomes "سجّلته بنفسك". A job form opens with an empty total ("كرر آخر زيارة" fills it only when tapped). When labour is above the total, a short line says the total became the labour. An empty total stays allowed (Q146). Same-day duplicates get Q157's question.
- **Why:** A silently pre-filled 150 logged duplicates; two "other" choices and an ambiguous tag confused testers.

### Q173 — Notifications inbox and permission (PM decision, 2026-12-04; UX #23, #37, PT-B8, SC-38.a)
- **Decision:** Tapping a notification marks it read where it is and runs its action (Q148); the list regroups next time it opens. No red dot on the bell when there is nothing new to read. The "turn on reminders" question is remembered per account, not per phone. Before sending the user to phone settings, the app says "هنفتح إعدادات الموبايل".
- **Why:** Cards jumping under the finger cause wrong taps, and a dot on an empty account distracts from adding the car.

### Q174 — Plans screens and tour (PM decision, 2026-12-04; UX #96, #115, #144, #154, SC-44, SC-50)
- **Decision:** The plans tour shows after the success screen, never before it. It shows once per account on a phone (every account that saw it is remembered). The limit sheet says the limit in words ("سيارتين") and Pro lists "سيارات بلا حد". The current plan's tile is clearly highlighted; the two compare tables get "أساسي / برو" headers. A billing note waits until payments exist (Q121).
- **Why:** The reward moment comes first; seeing the tour again after every account switch feels like nagging.

### Q175 — Passport only says "ready to sell" when there is something to show (PM decision, 2026-12-04; UX #104, #134, SC-35.a)
- **Decision:** With no records the passport says "ابدأ سجلّها" and shows no score or 0%; "جاهزة للبيع" appears only with at least one record. The two grey placeholder bars become real lines (records count, last reading date).
- **Why:** "Ready to sell" with nothing in it reads as broken and undermines trust.

### Q176 — Export, share and receive (PM decision, 2026-12-04; UX #146, #147, #148, #149, #156, #165, PT-B6, PT-B9, SC-41)
- **Decision:** Export has a car picker when there are 2+ cars; an empty period shows a message, not an empty file; after export a toast says the file is ready. Share: "بدون" stays (10 years is no expiry in practice); the car picker only picks (no edit/delete); add "انسخ الرابط"; "وصلك رابط؟" stays on the screen under its own heading. Receive: "اكتفي بالعرض" opens the shared history page (Q84 web link). Opening your own link says "دي مشاركتك", not "invalid".
- **Why:** Each change removes a dead end or a wrong message; no new screens.

### Q177 — Deleting and switching cars (PM decision, 2026-12-04; UX #66, #67, #97, #99)
- **Decision:** Deleting a car asks the user to type "حذف" (as Delete account), not the model name. "احذف السيارة" is a red text button at the end of the car page, not a big button where + usually is. The switch-car sheet only switches (edit and delete live on the car page). The "deleted" toast says it can be brought back from المحذوفات within 30 days.
- **Why:** The English model name blocked Arabic users; destructive actions should never sit where people expect "add".

### Q178 — Home and Timeline numbers say something true (PM decision, 2026-12-04; UX #86, #93, #121, #122, #125)
- **Decision:** An overdue part reads "متأخر 500 كم", never "0 كم". A snoozed part shows as "مؤجّلة" on Timeline, not overdue. Fuel averages appear after two full-tank fill-ups. Garage drops the km total across cars. The Expenses chart is hidden until a period has two costs.
- **Why:** Numbers with no meaning or that contradict each other make people distrust the rest.

### Q179 — 360° view stays off; no dead-end links (PM decision, 2026-12-04; UX #130, #142)
- **Decision:** The 360° view stays switched off (no artwork yet). Any link to a missing or off screen shows the error page with a back button instead of a spinner; `bestim://upgrade` with no or unknown feature opens Plans.
- **Why:** A spinner with no exit traps the user.

### Q180 — Reset email says to open it on the phone (PM decision, 2026-12-04; UX #19)
- **Decision:** The reset-password email (Arabic and English) adds one line: "افتح الرابط من نفس الموبايل اللي طلبت منه". No code switch.
- **Why:** The link only works on the same phone; a one-line note is far smaller than changing to 6-digit codes.

### Q181 — Recording a record: category-first steps, a receipt, and a "تم" stamp (Shady, 2026-12-04; Phase 6B)
- **Decision:** Manual service entry becomes four calm steps (what → how much → when and odometer → who and where). "What" starts from the car's 16 systems as pictures, then the system's services or its parts tree (sub-system → group → part), with due parts on top and one search over everything. Every save (manual, voice, expense) ends on a printed receipt with a green "تم" stamp and what changed for the car. Old records (visits and plain expenses) open as that receipt. The duplicate + on the Expenses tab is removed (the nav-bar + covers it). This replaces Q98's "no success screen for hand entry". Design: https://claude.ai/artifact/RqbXzK3DSpXrRdDGCxUwnn
- **Why:** The old form was text-only and felt like paperwork; with 2,047 parts and 229 services a flat list can't work, and a reward at the end shows the record mattered.

### Q182: All features free at launch, no prices (Shady, 2026-12-04)
**Decision:** Every account gets every feature with no limits; no prices are shown and nothing can be bought. Pro is the one active plan, marked Free; Basic (and Max on dev) are hidden; every user row moves to Pro.
**Why:** Apple's review (Guideline 2.1 information request, naming 3.1.1) rejects paid digital features that are not sold through Apple's in-app purchase, and the app has no payments yet. A Subscribe button that sells nothing also risks a 2.1 "incomplete" rejection.
**Spec for dev:** migration `20261206090000_launch_all_free.sql`. No app change. Undo from the dashboard Plans page once in-app purchase (Apple, Google, Huawei) exists. Known leftover: the plans page subtitle still says you can upgrade later.
**Addendum (Shady, 2026-12-04):** voice logging is capped at 20 recordings per person per day on the server (`VOICE_DAILY_LIMIT=20` on production; the built-in default is 30). Only recordings that produce records count.

### Q183: Round 1.2 scope (Shady with Ahmed's requests, 2026-12-11)
**Decision:** (1) No in-app purchase this round: refunds and cancellation get their rules and a public policy now; payments are a separate project. (2) The Basic plan allows **1 car** (was 2). (3) When a paid plan ends and the owner has more cars than the plan allows, a full-screen "pick the car you keep" screen opens on every launch until they choose; the other cars are locked (read-only, data kept) until they subscribe again. (4) A cancelled plan keeps its access until its end date (`user_plans.expires_at`); cancelling never shortens it. (5) Refund policy: full refund during a free trial; after a purchase, a refund within 24 hours only if no voice record was made. (6) Support email is `info@bestim-eg.com`; the address shown is Cairo, Obour City. (7) Voice AI goes back to Gemini 3.8 Flash (3.5 Flash-Lite made things up). (8) "App banners" means the store images; the website gets a full redesign from `design-v2/landing/`.
**Why:** Ahmed's requests after testing 1.1.0. Paid features can't be sold before Apple/Google/Huawei in-app purchase exists (Q182).
**Spec for dev:** plan and live tracker: `../docs/tracker-2026-12.html`. Wording of the refund page and the car-lock screen is decided when they are built (Phase 2).

### Q184: Pick-your-car lock when a plan ends (PM, 2026-12-11; Ahmed's voice note)
**Decision:** When the plan in force allows fewer cars than the owner has (live cars, deleted ones don't count), a full-screen "pick the car you keep" covers the app on every open until they choose (as many cars as the plan allows; one tap each, then "Keep this car"). The other cars are locked: gone from Home, pickers, Money, reminders and widgets; listed at the end of the car list and switcher with a lock and "Subscribe again to open it; its data is kept", which opens the plan sheet. A locked car can still be deleted. Locked cars still count toward the limit, so a new car can't be added in their place. When the plan allows them again (subscribed again), every car unlocks by itself on the next open. Basic now allows 1 car.
**Why:** Ahmed: lock, don't delete; force the choice; data stays until they subscribe again.
**Spec for dev:** migration `20261211090100_car_lock.sql` (`vehicles.locked_at`, `vehicle_lock_state()`, `keep_vehicles()`, `guard_locked_vehicle` triggers raising `vehicle_locked` on visits, logs, expenses, readings, reminders, tracked items, shares and on editing the car; `cap_rows` counts live rows only; Basic `max_cars` 1; Pro `voice_per_day` 20 = the server cap, D-122). App: `components/CarLockGate.tsx`, `useVehicles()` leaves locked cars out, `useLockedVehicles()`. Check: `supabase/tests/car_lock_check.sql` in the dev SQL editor (rolls back).

### Q185: Refund policy page and "plan until" line (PM, 2026-12-11; Ahmed's message)
**Decision:** New site page `refund` (app Help tabs, website footer and `/refund`, a link under the plans screen title, one line in the terms): free trial = full refund; after paying = full refund within 24 hours only if no voice record was made since paying; cancelling keeps the plan until the end of the paid period; store purchases are refunded through the store's own rules. The plans screen says "Your {plan} plan stays until {date}" when the plan has an end date, and its subtitle says every feature is free for now. Support and about pages show the address: Obour City, Cairo, Egypt.
**Why:** Ahmed's refund and cancellation rules; nothing is sold yet (Q182), so the page explains the rules ahead of in-app purchase. The 24-hour/no-voice check is enforced when in-app purchase is built (server: voice usage since the purchase time).
**Spec for dev:** migration `20261211090200_refund_page.sql`; `src/app/page/[slug].tsx` PAGES; `components/PlanCompare.tsx` (also D-114: a hidden plan the user is on is shown as theirs, from `my_entitlements`).

### Q186: "Oil & filter change" is an engine oil change (PM, 2026-12-11; QA BUG-007)
**Decision:** The catalog job "تغيير زيت وفلتر" (Oil & filter change) is merged into "تغيير زيت الموتور" (Engine oil change): searching either name finds the one tracked job (5,000 km / 6 months, the Home oil tile), and past records of it count as engine oil changes.
**Why:** An oil change normally includes the filter; two jobs for one service meant the more natural name gave no reminder.
**Spec for dev:** migration `20261211100300_oil_filter_is_engine_oil.sql` (aliases, jobs repointed, tracked items started, old job type deleted, a `jobs` trigger maps the old id from phones with an old catalog).

### Q187: Fuel averages are totals over the measured distance (PM, 2026-12-11; QA BUG-074)
**Decision:** The fuel card's averages (L/100 km, km/L, EGP per km) are all litres, money and km between full tanks added up and divided once, not the mean of each fill's own figure. "Latest" stays the last full-tank pair.
**Why:** A short top-up pair weighed as much as a long trip (5 EGP / 10 km and 4 EGP / 90 km showed 0.27 instead of 0.09); every fuel tracker averages by distance.
**Spec for dev:** `src/lib/fuel.ts` `consumption().average`; asserted in `fuel.check.ts`.

### Q188: One date rule for services and expenses (PM, 2026-12-11; QA BUG-012)
**Decision:** A service and an expense take the same dates: any past day, never a future one, picked on the phone's own calendar ("يوم تاني" on add record opens it, like the expense date chip). The 60-day list stays only as the fallback for a build without the date module.
**Why:** Older history (a service from last year) is exactly what owners log when they start; two different limits for the same kind of date looked like a bug. Past-dated readings are already checked on their own step (BUG-011/044).
**Spec for dev:** `src/components/DatePick.tsx` (`openDatePicker`, `IosDatePicker`), used by `add-record.tsx` and `money/AddExpense.tsx`. Android's calendar draws month and day names in the phone's language (the module has no locale option on Android); its buttons use the app's language (`common.done` / `common.cancel`). iOS follows the app language.

### Q189: The language screen starts on Arabic (PM, 2026-12-11; QA BUG-040)
**Decision:** The first-run language screen preselects العربية whatever the phone's language (was the phone's language). Its title, sub-line and Continue already follow the tapped card (Q161); now their font, alignment and arrow do too, before the layout flips on Continue.
**Why:** Bestim is Arabic-first for Egyptian owners, and many Egyptian phones run in English; English stays one tap away.
**Spec for dev:** `src/app/(onboarding)/language.tsx`; `Text` and `Button` take an optional `lang` for text in a language other than the app's.

## Round 1.3 (QA round 3 + ten new items; PM decisions made 2026-12-18 while the founder was away)

### Q190: Android skips the flying-car animation (PM; R3-001)
**Decision:** On Android the car does not fly between Home and Car details; it opens and closes normally. iPhone keeps the animation.
**Why:** The animation left a white screen after Back on Android; a plain transition cannot fail.
**Spec for dev:** `src/lib/carFlight.ts` (`Platform.OS !== 'android'`). Needs a real Android phone to confirm.

### Q191: Share links are new each time, end on a date, and can be stopped (PM; R3-010)
**Decision:** Every share creates a new link with an explicit end (7 days, 30 days, or 10 years for "no end"); older waiting links of the car expire; the screen shows the end date and a Stop sharing button.
**Spec for dev:** `src/app/account/share.tsx`.

### Q192: A reading flagged as odd can be typed again from the review screen (PM; R3-021)
**Decision:** "Type it myself" shows a number box and Save; "Photograph again" is removed because the scan flow cannot target an existing visit.
**Spec for dev:** migration `20261219090000_fix_visit_reading.sql`, `visit/review-reading.tsx`.

### Q193: Small QA decisions (PM; R3-009, R3-016, R3-024)
**Decision:** R3-009 keep the Arabic second line in the English app (it is a brand device). R3-016 deleting an expense asks first. R3-024 the dashboard Parts page now says it edits the older table, not the app's 228-job intervals.

### Q194: Petrol grade and gearbox on every car (PM; items 1, 5 and 9)
**Decision:** Add-car and edit-car ask petrol (80, 92 default, 95) / diesel / hybrid / electric and manual / automatic. Fuel prices per grade are set in the dashboard (Fuel prices); Add expense > Fuel estimates litres = amount / price until the person types their own.
**Spec for dev:** migration `20261219100000_car_setup_fuel.sql`, `components/CarSpecs.tsx`, `lib/fuelPrice.ts`.

### Q195: A reading is not a payment (PM; item 6)
**Decision:** A voice recording with only an odometer reading ends on a small "reading saved" page: no receipt, no money. A mixed recording prints only the paid lines and says "Odometer updated" under the receipt. The big "done" stamp is replaced by a small green check beside the receipt title.
**Spec for dev:** `capture/review-all.tsx`, `success.tsx` (`kind: 'odometer'`), `components/receipt/Receipt.tsx`.

### Q196: Widgets follow the app's own theme (PM; item 2)
**Decision:** The snapshot carries the app's light/dark choice; Android and iPhone widgets draw with the palette for it, not the phone's setting.
**Spec for dev:** `lib/widgetSnapshot.ts` (`theme`), `widgets/android.tsx`, `widgets/ios.tsx`.

### Q197: Sales (PM; item 4)
**Decision:** A plan can carry a sale price (monthly and/or yearly), two Cairo days and an Arabic/English name. The percent is never typed: floor((price - sale) / price x 100). The server's clock decides when it is live (`active_sales()`, `plan_price()`). The sale applies to the first payment only; renewals use the normal price. Shown in the app, on the website and previewed in the dashboard Plans page.
**Spec for dev:** migration `20261219110000_plan_sales.sql`, `lib/planRules.ts` (`priceNow`), `components/SaleLine.tsx`.

### Q198: Payments: one place to control them (PM; item 3)
**Decision:** Each platform (iPhone, Android, website) is set in the dashboard to Off, Paymob or Manual transfer, in Test or Live, with the methods allowed. Default everywhere is Off (everything free, as today). Store apps carry a dashboard warning: Apple and Google require their own billing for digital subscriptions. One payment = one month or one year, no auto-renewal. Pro is switched on only by the server: Paymob's signed message (HMAC checked, amount checked, same message cannot pay twice) or an admin approving a manual transfer. Coupons (percent, optional plan, dates, max uses) apply on top of the price in force. Live needs the typed word LIVE and live keys on the server; keys live only in Supabase secrets, never in git, the dashboard or the app. Refund: marks the record and ends the plan; the money goes back from Paymob's own dashboard.
**Spec for dev:** migrations `20261219120000..0200`, functions `create-payment`, `paymob-webhook`, dashboard `/dashboard/payments`, app `/pay`. Paymob's hosted checkout opens in the in-app browser (works on both phones without a native SDK).

### Q199: Location is optional and coarse (PM; item 8)
**Decision:** An Account switch (off by default) keeps one point rounded to about 100 m for each new visit or expense. The place field people already have (workshop / description) stays editable. Points are kept 12 months, deleted with the account, and the dashboard shows only 10 km areas with at least 3 records.
**Spec for dev:** migration `20261219130000_log_locations.sql`, `lib/location.ts`. Needs new native builds and the store privacy forms updated.

### Q200: Family car (PM; item 10)
**Decision:** The owner invites up to 4 people with a one-time 12-character code (48 hours, hashed in the database, 10 wrong tries an hour). Drivers see the car and every record, add their own visits, expenses and readings, edit only their own, and cannot edit, delete or share the car. When a driver leaves or deletes the account, their records move to the owner. Needs the `family_garage` plan switch (on for Pro and Max).
**Spec for dev:** migrations `20261219140000..0100`, `/family` screen. Tested with three accounts on dev.

- **Q201 (2026-12-18, Shady):** after paying, the user comes back into the app (Paymob redirects to the `paymob-webhook/back/<scheme>` address, which opens the app) and sees "Welcome to Pro" with the unlocked features to try. The website page `/ar/pay-done` stays for website payments only.

### Push "sent 0" root cause (2026-12-18)
- `service_role` had no SELECT on `profiles` / `admins`; fixed by `20261220090000_push_service_grants.sql`. New server-side reads need an explicit grant too.

### QA round 4 (2026-12-19)
- Family car keeps showing first names only (B-10, privacy by design).
- Android returns from Paymob through the website `pay-done` page with a "Back to Bestim" button, because Chrome blocks an automatic jump into the app (B-02).

### QA logic round (2026-12-21): Ahmed's rules and the choices made while fixing
- **Owner deletes the account** (L-07): asked per family car "delete it too, or leave it to the family". A left car moves at the final purge (day 30) to the driver who joined first (a Pro driver first).
- **Family car needs Pro for everyone** (L-08): owner and every driver; otherwise sharing is paused until they upgrade.
- **Family members may read each other's receipts:** accepted as is (no L-02).
- **Record location is always on** (L-21): no switch in the app; the phone's permission is the only choice. Points kept 12 months, cleared nightly. Replaces Q199's switch.
- **Reminders by km, time, or both** (L-24): default per job in the dashboard (Parts > Reminder rules), per car in the app (0 = switched off).
- **Voice with no km said** (L-22): takes the car's current reading, shown and editable.
- **Payments** (L-10, L-12): pending payments count toward a coupon or first-payment sale for 30 minutes; closing Paymob cancels the pending payment.
- **Wrong phone clock** (L-19): a future date is saved as today (Cairo).
- **Limits are per calendar month** (DB-01): Basic 5, Pro 50, Max no limit for voice; scans no plan limit. Hidden daily safety caps stay.
- **Location map** (DB-04): single ~100 m points for owner and admin, never who. Replaces Q199's "10 km areas only" rule on the dashboard.
