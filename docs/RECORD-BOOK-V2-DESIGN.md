# One record book: moving every record to v2 visits

Status: design, 2026-12-02. Fixes BUG-006 (+ merged BUG-018), BUG-020 (+ P5), BUG-027, UX #116; plans #87/#113.
Founder decision: **full move to v2 `visits` now, not a bridge**. Prior decisions: Q145, Q146 (`docs/decisions.md`),
`docs/FLOWS-11-14-AUDIT.md:85` ("Voice and manual must end in one VisitDraft saved through save_visit").
Everything below was checked against the code and the DEV database (`btfjrrimrqksylznkglc`, read-only queries) on 2026-12-02.

---

## 1. Summary (for the founder)

- Today the app keeps **two notebooks**: records said by voice go in one, records typed with "+ → يدوي" go in the other. Each screen reads only one of them, so records seem to disappear.
- After this change there is **one notebook**. Every way of adding a record (voice, typing it, the widget's "Done" button, a car received from a seller) writes to the same place.
- Home, Timeline, the car page, the part pages, reminders, the widget, export (PDF/CSV) and "share with a buyer" all read that one notebook, so they always agree.
- A buyer who receives a car now gets **all** its records, not only the voice ones.
- The first time anyone saves a record, the app asks once to turn on reminders, whichever way the record was added. Reminders come from every record.
- All the records already saved are copied into the new notebook once. Nothing is lost and no cost is counted twice.
- People who have not updated the app yet keep working: what they save is copied into the new notebook automatically.
- The rules that make a history trustworthy stay: a record can be changed freely for 24 hours, after that a reason is kept; an odd odometer reading is flagged.
- Typing a service record will use **one form** everywhere (new, edit, and fixing a voice card). Fuel and other costs keep their own form for now.
- The admin dashboard keeps showing the same numbers (records, by voice, by hand), now counted from the one notebook.

---

## 2. Current state map (grep-verified 2026-12-02)

### 2.1 Data on DEV right now
| | count |
|---|---|
| `maintenance_logs` | 12 (all `verified`, 0 corrections) |
| `visits` | 4, **0 with `legacy_log_id`** |
| logs with no visit copy | **12**: the backfill ran before these logs existed, so DEV already shows the gap the old-builds trigger must close |
| `expenses.from_log` | 4 (none adopted by a visit) · visit expenses: 3 |
| `tracked_items` | 7 · `reminders` (snoozes): 0 |
| `service_types` | 48 (47 live) · `job_types` 225 |

The backfill's English-name map (32 rows, temp table `v2_map` inside `backfill_v2_from_logs()`, `20261121120000_v2_backfill.sql:22-40`) resolves all 31 distinct job names on DEV. There is **no permanent `service_type` ↔ `job_type` table**.

### 2.2 Writers
| Writer | File:line | Writes |
|---|---|---|
| Voice review list (Save all) | `src/app/capture/review-all.tsx:94-110` → `saveLog` | `maintenance_logs` (source voice), `expenses`, `vehicles.current_odometer` |
| Quick-add sheet, maintenance mode | `src/app/capture/index.tsx:228-360` (`SAVE_LOG_KEY`) | `maintenance_logs` (offline queue) |
| Quick-add sheet, edit a log | `src/app/capture/index.tsx:234-260` | `maintenance_logs` update, or `correct_log` after 24 h |
| Quick-add undo / delete | `capture/index.tsx:272, 358-359`; `src/lib/removeRecord.ts:19-30`; `components/timeline/confirmRemove.ts:8-11` | hard delete of `maintenance_logs` (+ from_log expense) |
| Part schedule sheet | `src/components/timeline/ItemSheet.tsx:105-111` | `maintenance_logs.interval_km/months` direct or via `correct_log` |
| Snooze | `src/lib/snooze.ts:10-15` (callers `part.tsx:69`, `ItemSheet.tsx:77`) | `reminders` row (status dismissed) keyed by `service_type_id` |
| Log save helper | `src/lib/saveLog.ts:52-95`, default in `src/lib/queryClient.ts:38-44` | `maintenance_logs` |
| **Manual form (v2)** | `src/app/add-record.tsx:148-160` → `src/lib/saveVisit.ts:13-31` → `save_visit` | `visits`/`jobs`/`line_items`, `tracked_items`, one expense (`write_visit_expense`) |
| Visit delete / restore | `src/app/visit/[id].tsx:38-45`, `add-record.tsx:158`, `account/deleted.tsx:34` | `soft_delete_visit` / `restore_visit` |
| Widget buttons | `widget_action` (`20261104090000_db_hardening.sql:200-275`), called from `src/widgets/sync.ts:100` | `maintenance_logs` (mark_done, `details.from_widget`), `reminders` (snooze), `vehicles` |
| Share accept | `accept_share` (`20261202110000_share_links_respect_deletes.sql:53-115`), called `src/app/receive.tsx:34` | new car + copies `maintenance_logs`, `log_corrections`, non-from_log `expenses`. **Never copies visits.** It also copies visit expenses as plain expenses (they are `not from_log`) |
| DB triggers on logs | `log_expense` (`20260929101657:13`), `log_odometer` / needs_review (`20260929084605:30-75`), `guard_log_edit` 24 h (`20261012090000:12`), `log_removed` (`:48`), `guard_log_reading` (`20261202100000:5`), `guard_system_columns` (`20261104090000:15`) | expenses, odometer, status, removed_records |
| Voice AI | `supabase/functions/process-voice-log/index.ts:41, 79-83` | returns `serviceType` = a `service_types.name_en`; old builds parse this shape |

### 2.3 Readers (all read v1 unless marked v2)
| Reader | File:line | Reads |
|---|---|---|
| Query hooks | `src/lib/queries.ts:149-163` `useVehicleLogs`, `:166-176` `useLog`, `:179-196` `useSnoozes`, `:212-235` `useVehicleParts` + `needsAttention` | logs, reminders |
| Parts / health maths | `src/lib/parts.ts:33-84` `partStatus`, `latestPerType`, `lifeFraction`; `src/lib/health.ts:5-14` `partLife`, `carHealth` (plain average) | v1 Part |
| **Home** | `src/app/(tabs)/index.tsx:55, 62-64` | `useFirstRun`, `useVehicleParts` |
| **Timeline** | `src/app/(tabs)/timeline.tsx:51-55` (logs, parts, expenses, service types), `:123, 131` `carLog`, `:132, 184` needs_review banner, `:286-291` log rows → `/log/[id]`, `:116` delete, `:159` "Services" chip | v1; visit expenses show as plain cost cards (BUG-006 "expense card") |
| Timeline list builder | `src/lib/carLog.ts:30-42` (costs filtered only by `from_log`) | |
| Car page tabs | `src/app/vehicle/[id].tsx:40, 91`; `src/components/CarTabs.tsx:55, 104-112, 160-176, 206-210` | parts, logs |
| Garage | `src/app/(tabs)/garage.tsx:29-30` | parts → health |
| Switch car | `src/app/switch-vehicle.tsx:20-21` | parts |
| Update odometer | `src/app/update-odometer.tsx:62` (`nextServiceIn` preview from typed reading) | parts |
| 360 view | `src/app/car-360.tsx:24-43` | parts by service type name |
| Part page / history | `src/app/part.tsx:38-74, 135-138`; `src/app/part-logs.tsx:26-27, 54` | parts, logs, `serviceTypeId` param |
| Home alerts, part rows | `src/components/home/Alerts.tsx:15-45`; `src/components/PartStatus.tsx:25-91`; `ItemSheet.tsx:25-77` | `Part.log`, `Part.serviceType` |
| Passport | `src/app/passport.tsx:22-27, 52, 65` | logs count, receipts, parts |
| Record details | `src/app/log/[id].tsx:35-84, 158`; `log/corrections.tsx:21-26`; `log/review-reading.tsx:26-29, 88` | logs, `log_corrections` |
| Visit details (v2) | `src/app/visit/[id].tsx:29` (finds the visit inside `useVisits(current car)`, max 200) | visits |
| Services (v2) | `src/app/services.tsx:30-31, 127` | `tracked_health`, visits |
| Manual form helpers (v2) | `add-record.tsx:49-51, 73` (tracked, visits, old service types for `serviceTypeId` param) | mixed |
| Expenses tab | `src/app/(tabs)/expenses.tsx:155` (from_log → `/log/[id]`) | expenses |
| Success screen | `src/app/success.tsx:38, 95` (`serviceTypeId` → part page) | service types |
| First run / plans tour | `src/lib/firstRun.ts:7` (→ `components/Tour.tsx:25`, Home `:55`) | logs (UX #116) |
| Notifications | `src/lib/notifications.ts:109-140` (`syncNotifications`), plan in `src/lib/reminderPlan.ts:37-80`; ask in `notifications.ts:71` called only by `capture/index.tsx:231`, `review-all.tsx:142` | logs, reminders |
| Widgets | `src/widgets/sync.ts:104-121`; `src/lib/widgetSnapshot.ts:72-91` | logs, reminders |
| Export | `src/app/account/export.tsx:35, 45-58` (rows → `src/lib/export.ts:23-33` `ExportLog`) | logs |
| Share preview | `src/app/account/share.tsx:36-37, 46-47`; `get_share` (`20261202110000:4-20`, `log_count` = logs) | logs |
| Receive | `src/app/receive.tsx:27, 34` | `get_share`, `accept_share` |
| Admin dashboard | `admin_overview` (`20261022090000:76-95`), `admin_user_list` (`20261113160000:30-55`), `admin_user_detail` (`20261030090000:129-160`), `admin_user_logs` (`20261113170000:51-61`); used by `bestim-landing/src/app/dashboard/(app)/page.tsx:15-80`, `users/[id]/page.tsx:24-61`, `src/dashboard/UsersTab.tsx:30, 91` | logs, `log_corrections` |

---

## 3. Target model: visits are the only record book

Rule: after the cut-over the new app never reads or writes `maintenance_logs`, `log_corrections` or snooze rows in `reminders`.
The only v1 machinery that survives is the **old-builds trigger** (and the untouched v1 code paths old builds call), deleted by the cleanup migration.

### 3.1 How each v1 concept maps
| v1 | v2 | Decision |
|---|---|---|
| a log | a visit with one job | voice and manual both go through `save_visit` |
| `service_type_id` | `job_type_id` via the new map table | see 3.4 |
| `cost` + `from_log` expense | line items + one visit expense (`write_visit_expense`) | unchanged v2 rule |
| `interval_km/months` on the log | `tracked_items.interval_*` (per car override) | `save_visit` accepts an interval per job |
| latest log per type = a "part" | a `tracked_items` row (last done from `recompute_tracked`) | |
| `status` verified / needs_review / corrected | `visits.needs_review` + "corrected" = has a `visit_corrections` row | 3.2 |
| snooze in `reminders` by service type | `tracked_items.snoozed_until` | 3.3 |
| hard delete + `removed_records` + odometer step-back | soft delete (30 days) + same counter + same step-back | 3.2 |
| `source` voice/manual | `visits.source` (`manual`, `voice`, `widget`) | for admin stats |

### 3.2 Corrections, the 24-hour rule, needs_review (port, no redesign)
Founder rules Q98–Q101 stay. Implementation:
- **New table `visit_corrections`** (`id, visit_id → visits on delete cascade, reason text not null, before jsonb, after jsonb, corrected_at, corrected_by, legacy_correction_id uuid unique`). A visit has nested jobs, so a field-by-field diff like `log_corrections` doesn't fit; a before/after snapshot of the visit (same JSON shape `save_visit` takes) does, and the UI can show "was / now" per field it knows.
- **`save_visit` edit** (id given): if the visit's `created_at` is older than 24 h and anything changed, `p->>'reason'` is required (`needs_reason`, the same error code the app already handles), and a `visit_corrections` row is written. Within 24 h: free edit, no row.
- **`visits.needs_review boolean not null default false`**: `save_visit` ports the `log_odometer` rule (reading below the highest earlier reading, or more than 1,000 km/day since the previous one) → flag it and do not move the car's odometer. New RPC `confirm_visit_reading(visit_id)` clears the flag and moves the odometer (the review screen's "the reading is right"). The other review answer opens the edit form.
- **Protected columns:** extend `guard_system_columns` (`20261104090000:15`) to `visits`: from the API (`current_user = authenticated`) `created_at`, `legacy_log_id`, `needs_review` cannot be changed directly; `save_visit` sets `needs_review` after the guarded insert through a `bestim.correcting`-style transaction flag, like `correct_log` does today.
- **Delete:** `soft_delete_visit` also adds 1 to `vehicles.removed_records` when the visit is older than 24 h, and steps the car's reading back if this visit set it (same formula as `log_removed`, over live visits + `odometer_readings`). `guard_odometer` lets the step-back through with a transaction flag (`bestim.stepback`), because an RPC runs at trigger depth 1. `restore_visit` undoes both.
- Legacy copies carry the log's status (`needs_review`) and its `log_corrections` (one `visit_corrections` row each, `before = {field: old}`, `after = {field: new}`, `legacy_correction_id` set so re-runs don't duplicate).

### 3.3 Snoozes → tracked item
- `alter table tracked_items add column snoozed_until date`. Snooze = `update tracked_items set snoozed_until = today + 7` (RLS "own tracked items" already allows it). `snooze.ts` takes a tracked item id.
- Migration copies live snooze rows (`reminders.status = 'dismissed' and due_date > today`) through the map onto tracked items. Snoozes an old build makes after the cut-over are not mirrored (they last 7 days; skipped on purpose).

### 3.4 Voice output → job catalogue (Q146) and a real map table
- **New table `service_type_job_map (service_type_id uuid primary key → service_types, job_type_id uuid not null → job_types)`**, seeded from the 32 pairs now hard-coded in `backfill_v2_from_logs()` (join by `name_en`; the migration raises if any name doesn't resolve). RLS on, `select` policy for `authenticated`, plus **`grant select … to authenticated`**.
- `process-voice-log` **does not change**: old builds parse `serviceType` (a `service_types.name_en`). The new app maps `serviceType` → `service_types.id` → `job_type_id` with the map; unmapped or missing → custom job (`custom_name` = the card's title, specialist from the map's job, else `other`).
- A voice maintenance card becomes a `VisitJob` through the existing `visitDraft.ts` helpers: labor 0 + one `other` line holding the cost (Q146 total-only rule), each spoken part a `part` line with total 0, `intervalKm/Months` → the job's interval. Cards for the same car and date become **one visit with several jobs** (product question 4); the voice batch keeps one `client_id` per visit for safe retries.
- Unmapped v1 types (Brake Inspection, Coolant Check, AC Service, Transmission Check, Suspension Repair, Body & Paint, Glass, General Repair, 10 accessories, Car Wash) become custom, untracked jobs. Four of them had reminders in v1 → product question 8.
- The map also gives each job its **part picture**: `PartArt` keys on a service type `name_en` (`src/lib/partArt.ts`); a job uses the first mapped service type's name, else the system's fallback picture.

### 3.5 Widget "mark done" (`widget_action`)
Same signature (`p_service uuid`), two branches:
- `p_service` is a **tracked item** of that car (snapshots written by the new app): mark_done inserts a visit (`source 'widget'`, odometer = car reading if set) with one job (the item's job type, or a custom job + `part` line for a catalog-item tracked item) and labor 0, then `recompute_tracked`. No expense (0). Same-day double tap: no-op if a widget visit for that tracked item exists today. Snooze sets `snoozed_until`.
- `p_service` is a **service type** (widgets of old builds, or a snapshot not yet rewritten): the existing code path, unchanged; the log it writes is copied to a visit by the old-builds trigger.
- Widget snapshot (`widgetSnapshot.ts`) sends tracked item ids from the first sync after the update.

### 3.6 Share: `accept_share` copies visits; `get_share` counts visits
- `get_share.log_count` = count of the car's live visits (`deleted_at is null`). Column name unchanged, so old builds' receive screen still works.
- `accept_share` (keeping the BUG-029 checks: deleted car / deleted sender → `share not found`; and the BUG-026 `bestim.replaying` flag set around the copy, `guard_log_reading` unchanged): creates the car as today, then copies set-wise
  - every live visit of the car, including ones copied from old logs (the copies get `legacy_log_id` null; `source` kept, `needs_review` kept, photos **not** copied: they sit in the seller's storage folder, same as v1),
  - jobs and line items (if the share **excludes** expenses: `unit_price` null and `total` 0, so names, brands, part numbers stay and no money moves),
  - `visit_corrections` (cost fields dropped when expenses are excluded, as v1 does),
  - tracked items with their intervals (not `snoozed_until`), then `recompute_tracked(new car)`,
  - `write_visit_expense` for each copied visit when expenses are included,
  - other expenses only `where not from_log and visit_id is null` (today's version would double count once visits are copied).
- It no longer copies `maintenance_logs`. A receiver still on an old build sees the car with an empty v1 history until they update (risk 7.6).

### 3.7 Old builds: the logs → visits trigger, and `from_log` expenses
- `copy_log_to_visit(log maintenance_logs)` (security definer): upsert the visit by `legacy_log_id`, replace its job and line items (same shape as today's backfill: one job via the map, labor 0 + one `part` line holding the cost), carry `needs_review` and `source` (`details.from_widget` → `widget`), mirror new `log_corrections`, ensure the tracked item (mapped job with an interval: log's own, else the service default, stored as the car's interval) and `recompute_tracked`.
- **Money, no double counting:** the log's `from_log` expense is **adopted** (`update expenses set visit_id = …`); `write_visit_expense` is never called for a legacy copy. `log_expense` deletes and re-inserts the `from_log` row on every cost/date/title change; the copy runs after it (AFTER triggers fire by name: `log_expense` < `log_to_visit`) and re-adopts it. So there is always exactly one expense row per log, linked to its visit. The unique index `expenses_one_per_visit` guards it.
- Trigger `log_to_visit` AFTER INSERT OR UPDATE on `maintenance_logs` → copy; AFTER DELETE → `recompute_tracked(old.vehicle_id)` (the visit itself goes with `legacy_log_id … on delete cascade`).
- `backfill_v2_from_logs()` is rewritten to `perform copy_log_to_visit(l)` for every log without a visit (temp table gone, the map table is the one source). Idempotent; re-run at the production cut-over.
- Accepted edge (documented, not engineered around): if the same record is edited in the new app (visit) and later in an old build (log), the old build's edit wins.

### 3.8 Admin dashboard stats
Re-create `admin_overview`, `admin_user_list`, `admin_user_detail`, `admin_user_logs` to count **live visits** (`deleted_at is null`), `source` for voice / by hand (widget counts as by hand), `corrections` from `visit_corrections`, recent rows = visit date, first job name, visit total, source, needs_review/corrected. **Same JSON keys** (`logs`, `logs_7d`, `logs_voice`, `logs_manual`, `recent_logs`, rows `title, service_date, cost, currency, source, status`), so `bestim-landing` needs no code change. Add indexes `visits (created_at)` and `visits (user_id, created_at desc)` like `20261113160000:9-10`. Every log already has a visit copy, so counting visits alone is complete.

### 3.9 Screens: details, Services, one form (Phase 2 vs later)
**Phase 2 (this move):**
- **Record details merged:** `visit/[id].tsx` gains the trust label (verified / needs review / corrected), receipt, odometer, "amendments" link, and loads its own visit by id (today it searches the current car's first 200). `log/[id].tsx` becomes a redirect: look up the visit by `legacy_log_id`, `router.replace('/visit/[id]')`. `log/corrections.tsx` and `log/review-reading.tsx` move to `visit/corrections.tsx` and `visit/review-reading.tsx` on the new data.
- **Services:** reads the same `useCarParts` and `useVisits` as Timeline, so it agrees by construction. The chip stays for now.
- **One maintenance form:** every service record goes through `add-record.tsx`: new (`openManual`, "Mark done" with `?trackedId`), edit (`?visitId`, with the reason step after 24 h), and fixing a voice card (`?batch=<key>`: fills the draft from the card, Save writes back to the review list, not the database). `capture/index.tsx` loses its maintenance mode and becomes the fuel / running-cost form only. That is the record half of #113.

**Later (Phase 3 UX):** fold Services' specialist filter and "search a part" into the Timeline filter sheet, then remove `/services` (keep the route as a redirect: admin push "open screen: Services", Q148); merge the Expenses lime "+" sheet (`components/money/AddExpense.tsx`) with the `/capture` cost form (#87); duplicate-same-day prompt (product question 9).

### 3.10 BUG-027: one "after save" step, reminders from tracked items
- `notifications.ts` gets `afterRecordSaved(params)`: `if (await shouldAskNotifications()) router.push('/notify-permission', params)` else the caller's normal exit. Called by every record save path: `add-record.tsx` (new and queued offline), `review-all.tsx:142` (replaces its inline ask), and nowhere else (the widget has no UI; costs don't remind). Which records trigger it: product question 3.
- `syncNotifications` reads `vehicles` + `tracked_items` (with job / catalog names and default intervals) for all the user's cars in one query, builds parts with the shared builder (3.11), keys alerts `vehicleId:trackedItemId`, deep link `/part?vehicleId=…&trackedId=…`. `part.tsx` also accepts the old `serviceTypeId` (bell rows already delivered) and maps it.
- `queryClient.ts:94` already re-syncs after any successful mutation, so `SAVE_VISIT_KEY` saves reschedule too.

### 3.11 One parts / health calculation
Copies today: `parts.ts partStatus` (client), `health.ts partLife/carHealth` (plain average), SQL `item_health` / `tracked_health` / `car_health` (`20261121100000:142-195`, weighted), and three places that turn logs into parts: `queries.ts:212-233`, `notifications.ts:121-149`, `widgetSnapshot.ts:72-91`.

Decision: **the app computes with `parts.ts` only**, from `tracked_items` rows. It must work offline and preview a reading not yet saved (`update-odometer.tsx:62`), which a server call can't.
- `parts.ts` gets one pure builder `buildParts(vehicle, trackedRows, today)` → `Part[]` sorted by urgency; `partStatus` accepts `lastDate: null`.
- New `Part` shape: `{ id (tracked item), jobTypeId, name_en, name_ar, art, systemId, weight, intervalKm, intervalMonths, lastKm, lastDate, lastVisitId, status, snoozedUntil }`. No more `part.log` / `part.serviceType` (callers in 2.3 adapt).
- `useCarParts(vehicle)` in `queries.ts` replaces `useVehicleParts` (same `{ parts, isPending }` return); `notifications.ts` and `widgetSnapshot.ts` call `buildParts`. `useTracked` (`tracked_health` RPC) is dropped from `services.tsx` / `add-record.tsx`.
- `health.ts carHealth` stays the one car score; weighted or plain is product question 2.
- SQL `item_health` stays as the server mirror for future server push. A node check runs the same fixtures through `partStatus` and `select item_health(...)` on DEV and fails on any difference. Known gap: the SQL "soon" distance is always 1,000; TS uses 50 for `h` (hours, unused since cars-only); align TS to 1,000.

---

## 4. Migration plan (DB)

Written as files (never `supabase migration new`, it hangs), pushed to **DEV first** after `cat supabase/.temp/project-ref` = `btfjrrimrqksylznkglc`, verified, then `npm run types`. Every new table gets RLS **and explicit GRANTs** (a policy alone gives "permission denied"); every new function `revoke … from public, anon` + `grant … to authenticated` (or `service_role`).

| # | File | Does |
|---|---|---|
| 1 | `20261203090000_record_book_map.sql` | `service_type_job_map` + seed from the 32 pairs (raise if any miss), RLS select policy, `grant select to authenticated` |
| 2 | `20261203090100_visits_v1_parity.sql` | `visits.source` (check manual/voice/widget, default manual), `visits.needs_review`; `tracked_items.snoozed_until`; `visit_corrections` (RLS: own through the visit; `grant select, insert to authenticated`); `guard_system_columns` covers `visits`; `guard_odometer` honours `bestim.stepback`; copy live snoozes through the map; indexes `visits(created_at)`, `visits(user_id, created_at desc)` |
| 3 | `20261203090200_save_visit_v3.sql` | `save_visit`: `source`, per-job `interval_km/months` (upsert tracked item), 24 h rule + `reason` + `visit_corrections`, needs_review rule, keeps `client_id` (BUG-010); `soft_delete_visit` / `restore_visit` with `removed_records` and odometer step-back; `confirm_visit_reading(uuid)` |
| 4 | `20261203090300_log_to_visit.sql` | `copy_log_to_visit()`, trigger `log_to_visit` (insert/update/delete), `backfill_v2_from_logs()` rewritten on the map, run it once |
| 5 | `20261203090400_widget_v2.sql` | `widget_action` tracked-item branch (legacy branch untouched) |
| 6 | `20261203090500_share_copies_visits.sql` | `get_share` counts visits; `accept_share` copies visits/jobs/items/corrections/tracked items (3.6), BUG-026 flag and BUG-029 checks kept |
| 7 | `20261203090600_admin_stats_visits.sql` | the four admin functions on visits, same JSON keys |
| later | `2027xxxx_drop_v1_records.sql` | after old builds retire (product question 5): drop `log_to_visit`, the widget legacy branch, `correct_log`, `log_*` triggers; keep `maintenance_logs` / `log_corrections` read-only for a while, then drop; `service_types` stays (voice names + map) |

DEV verification after each push (read-only SQL plus a node script signed in as two DEV test users):
```sql
select count(*) from maintenance_logs l where not exists (select 1 from visits v where v.legacy_log_id = l.id);      -- 0
select count(*) from expenses e join visits v on v.legacy_log_id = e.log_id where e.from_log and e.visit_id is null; -- 0
select visit_id, count(*) from expenses where visit_id is not null group by 1 having count(*) > 1;                   -- none
-- money per user unchanged: snapshot sum(amount) by user_id before the push, compare after
```

**Production cut-over (at release, founder approves the push):**
1. Snapshot per user: log count, `sum(expenses.amount)`, tracked parts count.
2. `supabase link` to prod, check the ref, `supabase db push` (migrations 1–7; #4 runs the backfill).
3. `select public.backfill_v2_from_logs();` again (expect 0) and the three checks above; compare the snapshot (money equal; visits ≥ logs).
4. Deploy the dashboard? Not needed (same keys). Release the new builds on both stores. The trigger keeps old builds correct meanwhile, so DB-first is safe.
5. Add a dated line to `../docs/UPDATES.md` and `../docs/BACKEND.md`.

---

## 5. App plan (ordered commits)

Lint + typecheck + the `*.check.ts` scripts before each commit; show the result on the iPhone 16 simulator dev build, and on Android (features ship on both).

**`chore(db): record book migrations`** — files 1–5 and 7 from section 4, pushed to DEV, verified; `npm run types` (`src/types/database.ts`, drop the hand-added v2 RPC types).

**`chore(records): one parts builder and record hooks`**
- `src/lib/parts.ts`: `buildParts`, nullable `lastDate`, 1,000 for every unit; `parts.check.ts` + new SQL parity check script (`scripts/check-health-parity.mjs`).
- `src/lib/health.ts`: on the new `Part`.
- `src/lib/queries.ts`: `useCarParts`, `useVisit(id)`, `useServiceJobMap`; remove `useVehicleLogs`, `useLog`, `useSnoozes`, `useVehicleParts` once callers move (end of BUG-006 commit). New query keys (`['parts', …]`, `['visits', …]`), so cached v1 shapes are never read; the persister key is **not** bumped (that would drop queued offline saves).
- `src/lib/services.ts`: drop `useTracked`; `useVisits` keeps its 200 cap for lists.
- `src/lib/snooze.ts` → tracked item; `src/lib/removeRecord.ts` / `confirmRemove.ts` → `soft_delete_visit` for records (expenses unchanged); `refreshRecords` invalidates `visits`, `parts`.
- `src/lib/firstRun.ts` → visits (fixes UX #116).

**`chore(records): every save goes through save_visit`**
- `src/lib/saveVisit.ts`: `source`, `reason`, job intervals; `src/lib/visitDraft.ts`: `fromVoiceCard()` (card → `DraftJob` via the map), grouping by car + date.
- `src/app/capture/review-all.tsx`: maintenance cards → `saveVisit` (expenses/odometer cards unchanged); card edit → `/add-record?batch=`.
- `src/app/add-record.tsx`: `?visitId` edit mode (reason step after 24 h, `needs_reason`), `?batch` mode, `?trackedId` start; drop `useServiceTypes` / `serviceTypeId` except mapping old links.
- `src/app/capture/index.tsx`: remove maintenance mode and log editing (costs only); `src/lib/quickAdd.ts` chips → cost chips only.
- `src/components/timeline/ItemSheet.tsx`: schedule → `update tracked_items set interval_*`; Mark done → `openManual({ trackedId })`; `src/lib/reading.ts`: `openCapture` with a part opens `/add-record?trackedId`.
- `src/app/part.tsx`, `src/app/success.tsx`: `trackedId` params.
- `src/lib/queryClient.ts`: keep the `SAVE_LOG_KEY` default only to flush saves queued by the previous version (its logs reach visits through the trigger); nothing new enqueues it.

**`fix(BUG-006): Home and Timeline read the one record book`**
- `src/app/(tabs)/index.tsx`, `components/home/Alerts.tsx`, `components/PartStatus.tsx`: `useCarParts`.
- `src/app/(tabs)/timeline.tsx` + `src/lib/carLog.ts` (+ `carLog.check.ts`): تم = visits + expenses `where visit_id is null and not from_log` + readings; القادم = parts; review banner from `visits.needs_review` → `/visit/review-reading`; filter by system instead of v1 categories; rows → `/visit/[id]`.
- Same data for every other part / record reader: `components/CarTabs.tsx`, `app/vehicle/[id].tsx`, `(tabs)/garage.tsx`, `switch-vehicle.tsx`, `update-odometer.tsx`, `car-360.tsx` (+ `lib/car360.ts` group by `art`), `part.tsx`, `part-logs.tsx` (visits with that job), `passport.tsx`, `services.tsx`, `(tabs)/expenses.tsx:155` (a visit expense opens `/visit/[id]`).
- Details: merged `visit/[id].tsx`; `log/[id].tsx` redirect; `visit/corrections.tsx`, `visit/review-reading.tsx` (+ `confirm_visit_reading`); remove `log/corrections.tsx`, `log/review-reading.tsx`.
- Widgets in the same commit (they show Home's parts): `src/widgets/sync.ts`, `src/lib/widgetSnapshot.ts` on `buildParts`, ids = tracked items; migration 5 pushed.
- Done when: BUG-006 steps (oil change with and without 500 EGP) update Home and both Timeline tabs at once, Services agrees, Kia case (voice + manual) shows both.

**`fix(BUG-020): export, share and receive carry every visit`**
- Migration 6 pushed to DEV.
- `src/app/account/export.tsx`: all visits of the car (own query, no 200 cap) → `ExportLog` (title = job names, cost = visit total, location = workshop, status = needs review / corrected, photos); `src/lib/export.ts` unchanged; `export.check.ts` fixture from a visit.
- `src/app/account/share.tsx`: count = visits; `src/app/receive.tsx` unchanged (same `get_share` columns).

**`fix(BUG-027): ask once after any record, reminders from tracked items`**
- `src/lib/notifications.ts`: `afterRecordSaved`, `syncNotifications` on tracked items; `src/lib/reminderPlan.ts` (+ check): `PlanPart.trackedItemId` instead of `serviceTypeId`.
- Callers: `add-record.tsx` (online and offline saves), `review-all.tsx`.

**Cleanup (later release, with the drop migration):** delete `saveLog.ts`, `SAVE_LOG_KEY`, `log/[id].tsx` redirect, `useServiceTypes` where only the map needs it, `reminders` snooze code.

---

## 6. Open product questions (for the PM)

**Decided 2026-12-02 by the PM, see `docs/decisions.md` Q149–Q157** (1→Q149 keep the 24 h rule; 2→Q150 weighted, *Ahmed to confirm*; 3→Q151 ask after the first service record; 4→Q152 one visit per car + date + workshop; 5→Q153 60 days for old builds with an update prompt, *the prompt is not built yet: own item, not Phase 2*; 6→Q154 no phones or photos to the buyer; 7→Q155 count, and undo on restore; 8→Q156 make the 8 orphaned jobs tracked, *Ahmed to confirm the intervals*; 9→Q157 soft duplicate warning in Phase 3).

1. **Keep the 24-hour edit rule and "reason for the change" on visits?** Options: (a) keep as with logs (free 24 h, then a reason, shown as "corrected"); (b) drop it, visits always editable; (c) keep it only for cars that have been shared. Recommendation: (a). It is what makes a shared history believable, and it is already built for logs.
2. **Car health score: weighted or plain average?** (Already open for Ahmed since Q145.) Options: (a) weighted, brakes and tyres count double (spec 2.8, server); (b) plain average (today's app); (c) lowest part caps the score. Recommendation: (a), so the number follows the spec and future server reminders; scores shift a little once.
3. **When do we ask to turn on reminders?** Options: (a) after the first saved service record, however it was added; (b) only after a record that has a reminder (today's quick-add rule); (c) after any save including costs. Recommendation: (a): simple, matches BUG-027's expected result and the voice path.
4. **Several services said in one voice recording: one visit or one each?** Options: (a) one visit per car and date (one trip to the workshop, one total); (b) one visit per service (today's behaviour). Recommendation: (a), it matches how the manual form records a workshop trip.
5. **How long do we support old app versions?** The copying trigger keeps them working, but an old version won't see records added in the new one (or on a received car). Options: (a) show a "please update" screen after the release reaches most users; (b) keep the trigger for a fixed 60 days, then require the update; (c) keep it indefinitely. Recommendation: (b) with an in-app update prompt, then the cleanup migration.
6. **What does a buyer get from a shared car?** Options for (i) workshop phone numbers and (ii) receipt photos: copy or leave out. Recommendation: copy workshop names, brands and part numbers; leave out phone numbers and photos (the seller's private contacts and files), as v1 already leaves out photos.
7. **"N records removed" on a shared history with soft delete:** count a deleted visit older than one day (as v1)? And if it is restored within 30 days, take it back off? Recommendation: count it, and take it back off on restore.
8. **Old service types with no catalog job:** Brake Inspection, Coolant Check, AC Service and Transmission Check had reminders in v1 but become plain custom jobs (no reminder). Also Battery Check, Wheel Alignment, Full Inspection and Brake Disc map to catalog jobs that are not tracked, so a new record of them won't start a reminder. Options: (a) add / mark those jobs as tracked in the catalog with v1's intervals; (b) map them to the nearest existing job; (c) accept losing those reminders. Recommendation: (a); Ahmed owns the catalog values.
9. **Same service logged twice on the same day** (seen in BUG-006): warn before saving? Options: (a) a soft "you already logged this today, save again?"; (b) block it; (c) nothing. Recommendation: (a), in Phase 3.

---

## 7. Risks and how we test them

| # | Risk | Test |
|---|---|---|
| 7.1 | Money counted twice (log expense + visit expense, or a copied visit expense on share) | SQL checks in section 4 on DEV; per-user money snapshot before/after the push; node script as a DEV test user: insert a log with cost (old-build path), update the cost, delete it, and confirm exactly one expense row each time, linked to the visit |
| 7.2 | Old builds break (log insert fails because the copy fails, e.g. plan cap `max_logs` on visits, which also counts soft-deleted visits) | Node script inserts logs through the REST API with the user's token; a trigger error rolls back the log, so the test asserts the log insert succeeds; test at the Basic plan cap |
| 7.3 | Saves queued offline by the previous version are lost after the update | Keep `SAVE_LOG_KEY` default; do not bump the persister key; simulator: queue a save offline on the current build, install the new build over it, go online, check the visit appears |
| 7.4 | Odometer goes wrong (needs_review not ported, step-back on delete, BUG-026 same-day reading on accept) | Node script calls `save_visit` with a reading below the max and with a 2,000 km/day jump (flagged, odometer unchanged), deletes the visit that set the reading (steps back), accepts a share with a same-day lower record (no `lower_reading`) |
| 7.5 | RLS / grants: new table readable but "permission denied", or another user's rows visible | Node script with the anon key + two test users: read the map, read/insert own `visit_corrections`, fail on the other user's, snooze own tracked item only |
| 7.6 | Share regressions (deleted car still shareable, receiver on old build sees empty history) | Two DEV accounts: share a car with visits, legacy logs and expenses (with and without "include costs"); compare counts and totals; delete the car and the sender, link must fail (BUG-029). The old-build empty history is accepted and covered by question 5 |
| 7.7 | TS and SQL health disagree (Services vs Home) | Parity script: same fixtures through `partStatus` and `item_health` on DEV |
| 7.8 | Reminder alerts repeat once because alert keys change from service type to tracked item | Accepted (one repeat at most); check scheduled alerts on the simulator after the update |
| 7.9 | Widgets show stale or wrong parts, mark-done double writes | iOS widget on the iPhone 16 simulator and Android emulator: mark done twice in a row (one visit), snooze, old snapshot id still works (legacy branch) |
| 7.10 | Admin numbers jump | Compare `admin_overview` before/after on DEV: `logs` should equal live visits (≥ old log count), voice/manual split unchanged for legacy data |
| 7.11 | Timeline / export slow for big histories | Export queries all visits of one car; Timeline keeps the 200 cap; check timings with the DEV account that has the most visits |

Manual acceptance on the iPhone 16 simulator dev build (then Android): the three bugs' own steps, plus voice → Home/Timeline/part page, widget mark done → Timeline, share → receive on a second account, edit a record after 24 h (reason asked, "corrected" shown), delete and restore from Recently deleted.
