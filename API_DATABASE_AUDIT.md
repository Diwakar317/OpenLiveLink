# OpenLiveLink — API & Database Re-Audit (Zero-Assumption, Logic-Preserving Edition)

> **Audit Scope & Re-Verification Rules:**
> - **Read-Only:** Zero code, configuration, databases, or deployments were modified.
> - **No Assumptions:** Every claim is grounded strictly in inspected source files, SQL schemas, `git log` history, and safe read-only workspace checks (`npm run lint`, `vite build`, full caller scans, and `backups/payments-backup-2026-12-05.json` count). Where live production Postgres DDL or runtime data could not be queried directly from this workspace, this report explicitly states what is **verified from code/runtime** vs. **potential future/config risk**.
> - **Data & Logic Preservation:** Every recommended fix is explicitly designed to preserve existing statement parsing, `source_hash` values, `SYS_ALIASES_HASH` storage, grouping/KYC logic, JCB decryption, API response contracts, and all existing database rows.

---

## 1. Summary of Findings & System Baseline

### Verified Live Architecture & What Already Works
- **Payments Ledger (`543` backed-up rows in `backups/payments-backup-2026-12-05.json`):**
  - Live browser flows only call `supabase.from('payments')...eq('profile_id', 'Shri Vindvashini')` ([PayLedgerDashboard.jsx#L95-L99](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L95-L99)), `GET`/`POST /api/aliases` ([L102](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L102), [L138](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L138), [L202](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L202)), `DELETE /api/payments?id=...` ([L245](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L245)), and `POST /api/payments` ([L290](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L290)).
  - **Key Verification:** `GET /api/payments` (both `?mode=grouped` and filtered RPC analytics) and `PUT /api/payments` (`handlePut`) have **zero callers** anywhere in `src/` — they are legacy server routes retained in [api/payments.js](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js).
  - **Schema Documentation vs. Reality:** Live UI execution proves your production Supabase `payments` table *already* has `profile_id` and accepts negative debit amounts and `amount: 0` (`SYS_ALIASES_HASH`). Therefore, conflicts inside [database/schema.sql](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/schema.sql) reflect **stale checked-in SQL documentation** (from commit `18cabe2`), not a broken production database. Do **not** run `database/schema.sql` against production.
- **Fleet & Wi-Fi Dashboards:**
  - Single-machine setup (`HAR3DXS5K03564175`) synced via [api/cron.js](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js) / [scripts/extract.js](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js) and read via Supabase JS (`active_dates`, `machine_locations`, `machine_utilization`, `machine_daily_insights`, `airtel_usage`, `get_wifi_usage_analytics`).
  - Commit `9f75d39` intentionally isolated `insightsError` inside `api/cron.js` so Data Insights failures do not fail GPS or Utilization syncs.

### Issue Count After Filtering Out Assumptions & Non-Bugs

| Category | Critical | High | Medium | Low | Total |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Confirmed Bugs in Active Paths** | 2 | 4 | 5 | 2 | **13** |
| **Legacy / Unused Endpoints (`GET`/`PUT /api/payments`)** | 0 | 2 | 1 | 0 | **3** |
| **Config / Schema Docs / Future Growth Risks** | 1 | 2 | 2 | 2 | **7** |
| **Total** | **3** | **8** | **8** | **4** | **23** |

---

## 2. Detailed Findings (Verified Evidence Only)

### Critical Issues

#### C1. Fail-Open Cron Authentication When `CRON_SECRET` Is Missing *(Confirmed Bug — Active Path)*
- **Location:** [api/cron.js#L13](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L13), [api/cron.js#L80-L83](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L80-L83)
- **Evidence:**
  ```js
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
    return res.status(401).json({ error: "Unauthorized. Invalid CRON_SECRET." });
  }
  ```
- **Impact:** Works when `CRON_SECRET` is configured in env, **but** if `CRON_SECRET` is accidentally unset or empty, `/api/cron` becomes publicly executable without authentication.
- **Logic/Data-Safe Fix:** Reject requests if `!CRON_SECRET` (`return res.status(500).json({ error: 'CRON_SECRET not configured' })`) before comparing `Authorization`. **Zero impact** when `CRON_SECRET` is properly set in Vercel/cron-job.org.

#### C2. Silent `/api/aliases` Failure Resets `aliases = {}` and Risks Overwriting All Saved Aliases *(Confirmed Bug — Active Path)*
- **Location:** [PayLedgerDashboard.jsx#L102-L108](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L102-L108), [PayLedgerDashboard.jsx#L127-L143](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L127-L143), [api/aliases.js#L51-L56](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/aliases.js#L51-L56)
- **Evidence:**
  ```js
  const aliasRes = await authFetch('/api/aliases');
  let aliasDict = {};
  if (aliasRes.ok) {
    const ad = await aliasRes.json();
    aliasDict = ad.aliases || {};
  }
  setAliases(aliasDict);
  ```
  If `aliasRes` returns `401`/`500`/`404` while `supabase.from('payments')` succeeds, `fetchData()` finishes without setting `fetchError` and renders the UI with `aliases = {}`. Because `POST /api/aliases` replaces the entire `SYS_ALIASES_HASH` JSON object ([api/aliases.js#L51-L56](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/aliases.js#L51-L56)), saving any rename/unlink in that degraded state overwrites every existing alias in the database.
- **Logic/Data-Safe Fix:** Throw an error when `!aliasRes.ok` so `fetchData` sets `fetchError` instead of falling back to `{}`. Keep `SYS_ALIASES_HASH` storage and `POST /api/aliases` contract 100% unchanged!

#### C3. Public `USING (true)` Read RLS Policies on Telemetry Schemas & Unscoped Service-Role Writes *(Config / Architecture Risk)*
- **Location:** [database/active_dates_schema.sql#L7-L8](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/active_dates_schema.sql#L7-L8), [database/insights_schema.sql#L24-L28](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/insights_schema.sql#L24-L28), [database/utilization_schema.sql#L20-L24](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/utilization_schema.sql#L20-L24), [api/aliases.js#L22-L28](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/aliases.js#L22-L28), [api/payments.js#L22-L29](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js#L22-L29)
- **Evidence:**
  - Three SQL files explicitly create `FOR SELECT USING (true)` policies (`active_dates`, `machine_daily_insights`, `machine_utilization`), permitting unauthenticated `anon` key reads. `database/schema.sql` (`payments`) and `database/supabase_schema.sql` (`machine_locations`) have no RLS definitions in the repo *(live Supabase RLS on `payments` / `machine_locations` cannot be verified without querying DB settings)*.
  - `api/aliases.js` and `api/payments.js` check only `authClient.auth.getUser(token)` (validating *any* signed-in Supabase user) before executing service-role mutations across the entire table (`DELETE`, `POST`, `PUT`). If single-user mode is enforced via disabled Supabase signups, risk is low today; if another account exists or signup is enabled, any user can mutate all rows.
- **Logic/Data-Safe Fix:** Do **not** alter table structure or break single-user dashboard queries (`PayLedgerDashboard`, `FleetDashboard`, `WifiDashboard` all already authenticate via Supabase Auth before loading). Ensure Supabase public signups stay disabled, optionally restrict `/api/*` via an `ALLOWED_USER_EMAILS` env check, and audit live Postgres RLS (`TO authenticated USING (auth.uid() IS NOT NULL)` works identically for logged-in users).

---

### High Severity Issues

#### H1. Zero Timeouts, Retries, or Non-JSON Error Guards on External JCB API Calls *(Confirmed Bug — Active Path)*
- **Location:** [api/cron.js#L33-L48](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L33-L48), [api/cron.js#L57](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L57), [scripts/extract.js#L45-L60](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js#L45-L60), [lib/jcbUtilization.js#L36-L56](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/lib/jcbUtilization.js#L36-L56), [lib/jcbInsights.js#L32-L54](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/lib/jcbInsights.js#L32-L54)
- **Evidence:** All four `fetch(...)` calls to `customerui.jcblivelink.in` omit `signal: AbortSignal.timeout(...)`, have zero retry/backoff on transient 5xx/network blips, and assume `response.json()` / `JSON.parse(text)` returns valid arrays/objects (`api/cron.js#L57` also accesses `event.transactionTime.trim()` directly).
- **Logic/Data-Safe Fix:** Add a small fetch wrapper with `AbortSignal.timeout(12000)`, 1–2 retries on network/5xx errors, and defensive JSON/array validation. Request URLs, encrypted payloads, and parsed DB shapes remain 100% identical.

#### H2. Module-Scope Crash & Silent Anon-Key Fallback Across `api/*` *(Confirmed Bug — Active Path)*
- **Location:** [api/cron.js#L6-L20](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L6-L20), [api/aliases.js#L3-L22](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/aliases.js#L3-L22), [api/payments.js#L4-L22](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js#L4-L22), [scripts/extract.js#L10-L26](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js#L10-L26)
- **Evidence:**
  - `api/cron.js#L20` calls `createClient(SUPABASE_URL, SUPABASE_KEY)` at top level outside `handler`'s `try/catch` (missing env vars crash module import before returning JSON `500`).
  - `api/aliases.js#L21` and `api/payments.js#L22` pass `process.env.VITE_SUPABASE_ANON_KEY` directly to `createClient(SUPABASE_URL, ...)` without checking if `VITE_SUPABASE_ANON_KEY` is defined (note line `11`/`12` checked `SUPABASE_KEY` instead).
  - Server scripts fall back from `SUPABASE_SERVICE_ROLE_KEY` to `VITE_SUPABASE_ANON_KEY`, masking misconfigured server secrets as RLS failures.
- **Logic/Data-Safe Fix:** Read `SUPABASE_URL || VITE_SUPABASE_URL` and validate `VITE_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` lazily inside `try/catch` in handlers. Existing behavior with valid env vars is completely unchanged.

#### H3. Unchecked `active_dates.upsert` Error in `/api/cron` *(Confirmed Bug — Active Path)*
- **Location:** [api/cron.js#L71](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L71) vs. [scripts/extract.js#L104-L107](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js#L104-L107)
- **Evidence:** `await supabase.from('active_dates').upsert(...)` ignores `{ error }`. If that write fails, `machine_locations` gets today's GPS events while `FleetDashboard`'s `DatePicker` never includes today in `availableDates`. *(Also note: `insightsError` returning `200 OK` at `L134-L141` is verified intentional per commit `9f75d39`, though external HTTP status monitors like `cron-job.org` will report `200 OK` even when Insights failed unless checked or alerted separately.)*
- **Logic/Data-Safe Fix:** Destructure `{ error: dateError }` and log/report it cleanly without stopping telemetry syncs or altering existing JSON fields.

#### H4. Non-JSON Error Body Crash (`res.json()`) & Duplicate `source_hash` Batch Risk in Statement Upload *(Confirmed Bug + Verified Edge Risk — Active Path)*
- **Location:** [PayLedgerDashboard.jsx#L290-L299](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L290-L299), [api/payments.js#L108-L114](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js#L108-L114), [statementParser.js#L325-L330](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/utils/statementParser.js#L325-L330)
- **Evidence:**
  1. `PayLedgerDashboard.jsx#L297` runs `await res.json()` unconditionally when `!res.ok`. Any non-JSON server error (`502`/`504`/`413` HTML/text) throws `SyntaxError`, hiding the real error.
  2. `PayLedgerDashboard.jsx#L293` sends the entire statement array in one `POST /api/payments` body, and `api/payments.js#L112` upserts the entire array at once with `{ onConflict: 'source_hash' }`. If any two rows in the same statement upload share an identical `source_hash` (possible in `LAYOUT_A` when two identical amounts/descriptions occur on the same date), Postgres raises `21000: ON CONFLICT DO UPDATE command cannot affect row a second time`. *(Current `543` rows were already imported cleanly, so this applies to future duplicate-in-batch or huge multi-year uploads.)*
- **Logic/Data-Safe Fix:** Guard `res.json()` safely on client error handling, validate non-empty payload items, and chunk uploads (e.g., 250 rows/batch). **Do NOT alter the `source_hash` formula** (`L326-L330`), so existing hashes in Supabase remain 100% deduplicated against re-uploads.

#### H5. Future 1,000-Row PostgREST Truncation Threshold *(Scale / Growth Risk — Not Broken Today)*
- **Location:** [PayLedgerDashboard.jsx#L95-L99](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L95-L99), [FleetDashboard.jsx#L242](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/FleetDashboard.jsx#L242), [MachineUtilization.jsx#L242-L245](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/MachineUtilization.jsx#L242-L245)
- **Evidence:** Verified backup size is **`543` rows** (`backups/payments-backup-2026-12-05.json`), which fits safely under Supabase PostgREST's default `1,000`-row limit today. However, none of these three queries paginate with `.range()`, so once `payments` exceeds `1,000` transactions (or `active_dates`/`machine_utilization` exceed `1,000` days), rows past 1,000 will be silently truncated.
- **Logic/Data-Safe Fix:** Paginate `.from('payments')` in 1,000-row `.range()` steps when `data.length === 1000`. Same returned rows today (`1` request for `543` rows), and complete data automatically when `>1,000` rows exist!

#### H6. PostgREST `.or()` Operator Injection & UTC Month-End Drift in Legacy `GET /api/payments` *(Confirmed Bug — Currently Unused Endpoint)*
- **Location:** [api/payments.js#L144-L207](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js#L144-L207)
- **Evidence:** Trace confirmed **no frontend code calls `GET /api/payments`**. Inside that dead path: (a) `search` at `L146` escapes `%`/`_` but not PostgREST filter delimiters `,`, `(`, `)`, `.` inside `.or(...)`; (b) `L157` & `L198` use `new Date(year, mon, 0).toISOString().split('T')[0]` which shifts the month-end day backward by 1 day in IST (`UTC+05:30`); (c) `min_amount`/`max_amount` filter `payments` (`L165-L170`) without being forwarded to `get_payment_analytics` (`L190-L207`).
- **Logic/Data-Safe Fix:** Either remove unused `GET /api/payments` handlers (`?mode=grouped` & list analytics) after confirming zero external callers, or fix `.or()` sanitization, UTC month-end calculation (`Date.UTC(year, mon, 0)`), and `NaN` validation cleanly.

#### H7. Checked-In `database/schema.sql` Does Not Match Live Runtime `payments` Schema *(Documentation Drift — Do Not Run As-Is)*
- **Location:** [database/schema.sql#L3-L92](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/schema.sql#L3-L92) vs. live usage in [PayLedgerDashboard.jsx](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx), [api/aliases.js](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/aliases.js), [statementParser.js](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/utils/statementParser.js)
- **Evidence:** `database/schema.sql` still shows `CHECK (amount > 0)`, `transaction_id TEXT UNIQUE`, omits `profile_id`, and omits `profile_param` on `get_payment_analytics` — all disproven against your working live table by commit `1f25ab0` and live UI execution.
- **Logic/Data-Safe Fix:** Export live DDL from Supabase Dashboard and update `database/schema.sql` (plus add missing DDL for `airtel_usage` & `get_wifi_usage_analytics`) strictly for documentation/disaster-recovery parity without altering live data.

#### H8. Multi-Machine Assumption Risk on Fleet Queries *(Future Risk — Works for Single Machine Today)*
- **Location:** [FleetDashboard.jsx#L267-L272](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/FleetDashboard.jsx#L267-L272), [MachineUtilization.jsx#L242-L270](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/MachineUtilization.jsx#L242-L270), [DataInsights.jsx#L49-L103](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/DataInsights.jsx#L49-L103)
- **Evidence:** Queries omit `.eq('machine_id', ...)` despite `(machine_id, ...)` composite indexes. This works today because cron/scripts only sync `HAR3DXS5K03564175`, **but** adding a second machine would mix rows and crash `MachineUtilization.jsx#L270`'s `.maybeSingle()` (`PGRST116`).
- **Logic/Data-Safe Fix:** Only needed if adding a second machine (add `.eq('machine_id', selectedMachineId)`). Leaves single-machine logic untouched today.

---

### Medium Severity Issues

#### M1. Stale Async Race Conditions on Rapid Date / Month / Cycle Switches *(Confirmed Bug — Active Path)*
- **Location:** [FleetDashboard.jsx#L254-L287](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/FleetDashboard.jsx#L254-L287), [MachineUtilization.jsx#L258-L284](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/MachineUtilization.jsx#L258-L284), [DataInsights.jsx#L90-L124](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/DataInsights.jsx#L90-L124), [WifiDashboard.jsx#L106-L147](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/WifiDashboard.jsx#L106-L147)
- **Evidence:** None of the four view fetch effects track request cancellation or sequence IDs (`latestRequestIdRef`), so slower earlier responses can overwrite newer selections if dates/months/cycles are clicked rapidly.
- **Logic/Data-Safe Fix:** Guard state updates with a monotonically increasing request ref ID (or cleanup `cancelled` flag). Zero change to UI, filters, or data.

#### M2. `scripts/extract.js` Uses UTC Date for GPS Loop vs. IST Elsewhere + Code Duplication *(Confirmed Bug — Active Worker)*
- **Location:** [scripts/extract.js#L128](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js#L128) vs. [scripts/extract.js#L161](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js#L161) and [api/cron.js#L86](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L86)
- **Evidence:** `scripts/extract.js#L128` formats backfill dates via `.toISOString().split('T')[0]` (UTC date) instead of `'Asia/Kolkata'` `en-CA`, and duplicates `fetchLocationData`/`saveToSupabase` from `api/cron.js`.
- **Logic/Data-Safe Fix:** Compute `targetDate` in IST (`en-CA`) inside `scripts/extract.js` and extract shared location sync into `lib/jcbLocations.js`.

#### M3. Swallowed Metadata Fetch Errors (`active_dates`, Oldest Month, Oldest Wi-Fi Cycle) *(Confirmed Bug — Active Path)*
- **Location:** [FleetDashboard.jsx#L242](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/FleetDashboard.jsx#L242), [MachineUtilization.jsx#L242](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/MachineUtilization.jsx#L242), [DataInsights.jsx#L49](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/DataInsights.jsx#L49), [WifiDashboard.jsx#L86-L97](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/WifiDashboard.jsx#L86-L97)
- **Evidence:** All four initial date-range lookups ignore Supabase `error` responses. In `WifiDashboard.jsx#L93-L96`, an error silently hides all previous billing cycles except `[candidates[0]]` (and `generateBillingCycles(24)` caps history at 24 cycles).
- **Logic/Data-Safe Fix:** Log and surface non-blocking warnings when date-range metadata fails so users know why historical dates didn't populate.

#### M4. Repeated Date/Cycle Lookups on Route Switching *(Confirmed Efficiency Issue — Active Path)*
- **Location:** [FleetDashboard.jsx#L240](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/FleetDashboard.jsx#L240), [MachineUtilization.jsx#L240](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/MachineUtilization.jsx#L240), [DataInsights.jsx#L47](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/DataInsights.jsx#L47), [WifiDashboard.jsx#L81](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/WifiDashboard.jsx#L81)
- **Evidence:** Navigating between Fleet sub-tabs (`Event Map` ↔ `Utilization` ↔ `Data Insights`) or `WI-FI` unmounts components and discards `availableDates` and `WifiDashboard`'s `cycleCacheRef`, re-running Supabase metadata/RPC queries on every tab switch.
- **Logic/Data-Safe Fix:** Cache metadata/cycle RPC results in a short module-level memory map (e.g. keyed by user session + cleared on Sign Out / explicit Retry).

#### M5. `api/cron.js` Yesterday Computation Uses Host-Timezone `setDate` Before IST Formatting *(Confirmed Minor Bug — Edge Timezone)*
- **Location:** [api/cron.js#L105-L107](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L105-L107)
- **Evidence:** `const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1); yesterday.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });`. Subtracting `86400000` ms from `Date.now()` avoids host-local DST/date-boundary quirks.
- **Logic/Data-Safe Fix:** `new Date(Date.now() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })`. Identical output during normal hours, guaranteed safe at midnight boundaries.

#### M6. Local `vite dev` API Middleware Mutates `process.env` & Leaks ESM Cache Entries *(Dev-Only Bug)*
- **Location:** [vite.config.js#L14-L44](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/vite.config.js#L14-L44)
- **Evidence:** Loads `.env` and mutates `process.env` plus imports `?update=${Date.now()}` on every `/api/` request in dev. Does not affect Vercel production deployments.
- **Logic/Data-Safe Fix:** Load dev env once inside `configureServer` rather than inside every request.

#### M7. Unvalidated `amount` in Unused `PUT /api/payments` (`handlePut`) *(Confirmed Bug — Currently Unused Endpoint)*
- **Location:** [api/payments.js#L254](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/payments.js#L254)
- **Evidence:** `parseFloat(amount)` without `Number.isFinite` check lets `NaN` reach `.update(updates)`. Has zero UI callers today.
- **Logic/Data-Safe Fix:** Validate `Number.isFinite(parsed)` before updating (or remove unused `handlePut`).

#### M8. `api/cron.js` Accepts Any HTTP Method *(Confirmed Minor Gap)*
- **Location:** [api/cron.js#L77-L84](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L77-L84)
- **Evidence:** Unlike `api/aliases.js` and `api/payments.js`, `api/cron.js` never checks `req.method` (allows `GET`, `POST`, `HEAD`, etc. — note `cron-job.org` typically hits `GET`, so allowlist `GET`/`POST`, not single-method only!).
- **Logic/Data-Safe Fix:** Explicitly allow `GET` and `POST` (`405` otherwise) so standard `cron-job.org` `GET` pings keep working identically.

---

### Low Severity Issues

#### L1. `airtel_usage`, `get_wifi_usage_analytics`, and `unique_machine_event` Missing from Consolidated Schema Docs *(Documentation Drift)*
- **Location:** [WifiDashboard.jsx#L87-L115](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/WifiDashboard.jsx#L87-L115), [database/supabase_schema.sql](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/supabase_schema.sql), [database/deduplicate.sql](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/database/deduplicate.sql)
- **Recommended Fix:** Export live DDL/RPC definitions into `database/` for completeness; zero production impact.

#### L2. `AuthContext` `getSession()` Lacks `.catch()` Fallback *(Potential Risk)*
- **Location:** [AuthContext.jsx#L13-L18](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/context/AuthContext.jsx#L13-L18)
- **Recommended Fix:** Add `.catch(() => setSession(null)).finally(() => setLoading(false))`.

#### L3. `authFetch` Sends Requests Even When Session Token Is Missing *(Minor Auth Flow)*
- **Location:** [PayLedgerDashboard.jsx#L45-L55](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L45-L55)
- **Recommended Fix:** Reject early with clear re-auth prompt if `!session?.access_token` instead of hitting `/api/*` without a token.

#### L4. Zero Automated Test Suite in Repo *(Confirmed Gap)*
- **Location:** [package.json#L6-L11](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/package.json#L6-L11)
- **Recommended Fix:** Add `node --test` / `vitest` unit tests (critical first step before touching any parser/grouping code in future!).

---

## 3. Prioritized Remediation Checklist (Strictly Logic- & Data-Preserving)

### Phase 1 — Safe Zero-Risk Hardening (Zero Behavior Change to Working Flows)
- [ ] **Fail closed on missing `CRON_SECRET`** ([api/cron.js#L80-L83](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L80-L83)) and allow `GET`/`POST` only.
- [ ] **Fix `/api/aliases` silent-empty overwrite** in [PayLedgerDashboard.jsx#L102-L108](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L102-L108) (`if (!aliasRes.ok) throw ...` — keeps `SYS_ALIASES_HASH` format identical).
- [ ] **Check `{ error }` on `active_dates.upsert`** in [api/cron.js#L71](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/api/cron.js#L71).
- [ ] **Move `createClient` inside handlers + validate env vars explicitly** (`api/cron.js`, `api/aliases.js`, `api/payments.js`).
- [ ] **Add `AbortSignal.timeout`, retries & JSON guards** to JCB fetch calls (`api/cron.js`, `lib/jcbUtilization.js`, `lib/jcbInsights.js`, `scripts/extract.js`).
- [ ] **Fix `scripts/extract.js#L128` UTC → IST date** (`en-CA`, `Asia/Kolkata`) & `api/cron.js#L105` `Date.now() - 86400000`.
- [ ] **Safe error JSON parsing** at [PayLedgerDashboard.jsx#L297](file:///c:/Users/Diwak/Documents/projectws/OpenLiveLink/src/components/PayLedgerDashboard.jsx#L297) and `.catch()` on `AuthContext` `getSession()`.

### Phase 2 — Scalability & Async Resilience (Same Outputs, Faster / Future-Proof)
- [ ] **Add request-ID / cancellation guards** to `useEffect` fetchers across `FleetDashboard`, `MachineUtilization`, `DataInsights`, and `WifiDashboard`.
- [ ] **Paginate `.from('payments')` in 1,000-row chunks** in `PayLedgerDashboard.jsx` (and `active_dates` / `machine_utilization` date queries) — zero change to current 543-row output, prevents silent truncation past 1,000 rows.
- [ ] **Surface metadata lookup errors** instead of silently ignoring Supabase errors on initial date/cycle queries.
- [ ] **Deduplicate `source_hash` within an upload batch / chunk large uploads** without changing the `source_hash` formula itself.

### Phase 3 — Legacy Cleanup, Docs & Tests (Verify Live DB First)
- [ ] **Audit live Supabase RLS policies & DDL** directly in Supabase Dashboard (`payments`, `machine_locations`, `airtel_usage`, `active_dates`, `machine_daily_insights`, `machine_utilization`), restrict `USING (true)` to `authenticated`, and update `database/*.sql` docs cleanly.
- [ ] **Either clean up or harden unused `GET`/`PUT /api/payments`** (`or()` sanitization, UTC month-end fix, `Number.isFinite(amount)`).
- [ ] **Add unit tests** (`node --test`) for `statementParser.js` + `api/*` handlers before future feature changes.

---

## 4. Checks Executed & Remaining Verification Steps

### Executed Safe Checks
- `npm run lint` (`oxlint`, 28 files, 92 rules): **Exited 0 — 0 warnings, 0 errors.**
- `npm run build` (`vite build`): **Exited 0** (`1.45s`).
- `git log --stat`: Verified timeline of `database/*.sql` vs. `api/*` fixes (`1f25ab0`, `18cabe2`, `9f75d39`).
- Call-site scan across `src/`, `api/`, `lib/`, `scripts/`: Verified `GET /api/payments` and `PUT /api/payments` have **zero frontend callers**.
- Read-only count on `backups/payments-backup-2026-12-05.json`: Verified **`543` rows** (safely under the 1,000-row PostgREST cap today).

### Could Not Verify Without Live Database Access
- Live Supabase RLS policies, triggers, constraints, and column definitions on `payments`, `machine_locations`, and `airtel_usage` (checked-in `database/*.sql` files are verified incomplete/stale relative to live app behavior).
- Live `Vercel` environment variables (`CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_ANON_KEY`).
