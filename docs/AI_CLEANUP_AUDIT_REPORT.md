# System Architecture Zero-Hallucination Audit & AI Code Cleanup Report

- **Audit Date**: 2026-12-21
- **Audit Mode**: **Read-Only Audit Gate** (zero source files modified, deleted, or refactored)
- **Workspace Commit**: `86e68e2` (`main`)
- **Static Scan Artifacts**: `artifacts/phase1-audit/` (gitignored)

---

## 1. Phase 1: Physical Inventory & Measured Baseline

### 1.1 Target Existence & Relocation Inventory

| Target | Path | Status | Actual LOC | Notes |
|---|---|---|---|---|
| Target 1 (Prod Orders Entry) | `functions/src/routes/orders.ts` | `FOUND` | 596 | Route entrypoint delegating to `functions/src/routes/orders/*` |
| Target 1 (Prod Orders Split) | `functions/src/routes/orders/{validator,repository,service,submit,mutation,checkout,kds}.ts` | `FOUND` | 1,454+ | 7 modular files under `functions/src/routes/orders/` |
| Target 1 (Local Orders Entry) | `src/server/routes/orders.ts` | `FOUND` | 41 | Delegates to 5 files in `src/server/routes/orders/{queries,submit,mutations,checkout,kds}.ts` |
| Target 1 (Shared SSOT) | `shared/src/*` | `FOUND` | 1,956+ | `@sabay/shared` (`storeSchedule.ts`: 888L, `index.ts`: 566L, `ssotHelpers.ts`: 502L) |
| Target 2 (Frontend Order State) | `src/context/OrderDataContext.tsx` | `FOUND` | 193 | **No `OrderActionsContext` exists** (0 matches in `src/`) |
| Target 2 (Live Orders Hook) | `src/hooks/useLiveOrders.ts` | `FOUND` | 300 | Delegates mutations to `src/hooks/orders/useOrderMutations.ts` (533L) |
| Target 2 (Offline Queue) | `src/lib/offlineQueue.ts` | `FOUND` | 438 | IndexedDB + `safeStorage` + BroadcastChannel lock + exponential backoff |
| Target 2 (Firebase Init) | `src/lib/firebase.ts` | `FOUND` | 294 | Lazy Firestore SDK + iOS Safari `memoryLocalCache()` fallback |
| Target 3 (Manager Dashboard) | `src/components/ManagerDashboard.tsx` | `FOUND` | 888 | 2 `useState`, 4 `useEffect`, 0 direct `fetch`, **67 props**, 6 manager hooks |
| Target 4 (Local Server) | `server.ts` + `src/server/*` | `FOUND` | 352 (+ `src/server/*`) | Full parallel in-memory + diskPersistence Express server (NOT thin adapter) |
| Target 4 (Prod Cloud Functions) | `functions/src/index.ts` | `FOUND` | 525 | Gen 2 (`asia-east1`, `256MiB`, `concurrency: 80`), `imageApi` (`1GiB`), 6 triggers/crons |
| Infrastructure & Rules | `firebase.json`, `firestore.rules`, `storage.rules` | `FOUND` | 201 / 120 / 19 | Named DB `ai-studio-sabaythaibbqtabl-84418196-9d0c-459c-bced-ddc424dfba07` |

### 1.2 Static Scan Metrics (`artifacts/phase1-audit/`)

- **Total source files scanned**: 318 (`>= 300 LOC`: **95 files**)
- **Top non-i18n/non-test large files**:
  - `shared/src/utils/storeSchedule.ts`: **888 LOC**
  - `src/components/ManagerDashboard.tsx`: **888 LOC**
  - `src/components/CustomerOrderView.tsx`: **769 LOC**
  - `src/components/KitchenDisplaySystem.tsx`: **731 LOC**
  - `functions/src/validators.ts`: **647 LOC**
  - `functions/src/routes/orders.ts`: **596 LOC**
  - `functions/src/services/notification.ts`: **573 LOC**
  - `functions/src/routes/settings.ts`: **549 LOC**
  - `src/context/RestaurantDataContext.tsx`: **548 LOC**
  - `src/server/routes/settings.ts`: **543 LOC**
  - `src/hooks/manager/useManagerCheckout.ts`: **541 LOC**
  - `functions/src/helpers.ts`: **540 LOC**
  - `src/hooks/orders/useOrderMutations.ts`: **533 LOC**
  - `functions/src/index.ts`: **525 LOC**
- **`jscpd` (Dual Backend, min-lines=8, min-tokens=40)**: **62 exact clones**, **711 duplicated lines (6.21%)** across 45 TS files.
- **`jscpd` (Whole Project, min-lines=12, min-tokens=60)**: **42 exact clones**, **667 duplicated lines (1.05%)** across 241 TS/TSX files.
- **`madge --circular src`**: **5 circular dependencies** (all type-only cycles between `src/server/routes/orders.ts` and its 5 sub-routers `checkout.ts`, `kds.ts`, `mutations.ts`, `queries.ts`, `submit.ts` importing `type OrderRouteContext`).
- **`madge --circular functions/src`**: **0 circular dependencies**.
- **`knip` (root & functions)**: 14 unused files flagged in root (12 are false positives: `functions/src/index.ts`, `hardware/pos_bridge.js`, and 10 CLI/E2E scripts under `scripts/`; **2 genuine unused files in `src/`**: `src/components/manager/modals/ManagerModalErrorBoundary.tsx` and `src/config/features.ts`).

### 1.3 Measured Master Quality Gate Baseline (`npm run audit:all`)

Command executed: `npm run audit:all` (Duration: 57.81s, Exit Code: 0):

| Stage | Status | Measured Result | README Claim Drift |
|---|---|---|---|
| Security Audit (`scripts/run_security_audit.cjs`) | **PASS** | 23/23 checks | — |
| Performance Audit (`scripts/run_perf_audit.cjs`) | **PASS** | 24/24 checks | — |
| Cost Guard Audit (`scripts/run_cost_audit.cjs`) | **PASS** | 23/23 checks | — |
| TypeScript (`npx tsc --noEmit`) | **PASS** | 0 errors | — |
| Vitest (`npx vitest run`) | **PASS** | **421/421 passed** | README claims 394 tests (drift: +27) |
| Production Build (`npm run build`) | **PASS** | `index-*.js`: **118.54 KB** raw / **29.54 KB** brotli; `dist/server.cjs`: **314.28 KB** | README claims 119.42 KB (drift: -0.88 KB) |

> **Verification Boundary Note**: The full `npm run audit:all` suite (including 421 Vitest unit/integration tests) was executed and verified locally. Live Firebase Emulator Suite (`firebase emulators:start`) was **not** launched in this read-only pass, so end-to-end runtime flows below are explicitly labeled `[STATIC_TRACE_ONLY]` unless verified by Vitest (`[VITEST_VERIFIED]`).

---

## 2. Deliverable A: Evidence-Backed Frontend/Backend Interaction Diagram

```mermaid
flowchart TD
    subgraph FE_UI["Frontend Views (src/components/)"]
        COV["CustomerOrderView.tsx (769L)"]
        KDS["KitchenDisplaySystem.tsx (731L)"]
        MD["ManagerDashboard.tsx (888L, 67 props)"]
        DPU["DishPhotoUploader.tsx"]
        SLG["StaffLoginGate.tsx"]
    end

    subgraph FE_STATE["State, Hooks & Offline Layer"]
        ODC["OrderDataContext.tsx (193L)\n[No OrderActionsContext split]"]
        ULO["useLiveOrders.ts (300L)\nonSnapshot(limit 200) + 15s fallback"]
        UOS["useOrderSubmit.ts (199L)\nclientOrderId + BroadcastChannel"]
        OQ["offlineQueue.ts (438L)\nIDB + safeStorage + Backoff\n[BUG: discards 403 expired token]"]
        API["api.ts (93L)\napiFetch + Bearer + AppCheck\n[BUG: 403 does not trigger logout]"]
        FB["firebase.ts (294L)\nDesktop IDB / iOS memoryLocalCache()"]
    end

    subgraph SHARED["SSOT (@sabay/shared)"]
        SSOT_P["orderCalculationService\n(Pricing, Promo, ServiceCharge)"]
        SSOT_S["orderStateMachine.ts\nVALID_ORDER_STATUSES"]
        SSOT_T["storeSchedule.ts (888L)\nOperating Hours & Takeout Pickup"]
    end

    subgraph PROD_BE["Production Backend: Cloud Functions Gen 2 (functions/src/)"]
        F_IDX["functions/src/index.ts (525L)\napi (256MiB) & imageApi (1GiB)"]
        F_AUTH["functions/src/auth.ts (218L)\ncreateStaffAuthMiddleware\n[Returns 403 on expired token]"]
        F_ORD["functions/src/routes/orders.ts (596L)\n+ orders/{validator,repo,submit,mutation,checkout,kds}"]
        F_SET["functions/src/routes/settings.ts (549L)\ninvalidateAllSettingsCaches()"]
        F_TRIG["Firestore Triggers & Crons\nonMenuItemWritten, onReservationCreated,\nonOrderCreated, onOrderCompleted,\narchiveSettledOrdersNightly, autoDeleteExpiredIdempotencyKeys"]
    end

    subgraph LOCAL_BE["DUAL-TRACK RED ZONE: Local Dev Server (server.ts + src/server/)"]
        S_IDX["server.ts (352L)\nIn-Memory State + diskPersistence"]
        S_MW["src/server/middleware.ts (78L)\nCORS *, relaxed CSP"]
        S_ORD["src/server/routes/orders/*\n[NO requireStaffAuth on mutations;\nhard-deletes orders; status drift]"]
    end

    subgraph DATA["Firebase Data & Rules Layer"]
        FS_ORD[("Firestore /orders\nStaff read; create blocked;\nupdate locks financial fields")]
        FS_ARC[("Firestore /archived_orders\nStaff read-only")]
        FS_IDEM[("Firestore /_idempotency_keys\nBackend-only")]
        FS_SEC[("Firestore /secrets & /settings\nBackend-only")]
        GCS[("Cloud Storage /dishes/**\nPublic read, staff/Admin write")]
    end

    subgraph EXT["External Services & Hardware"]
        NOTIF["functions/src/services/notification.ts\nLINE Messaging API & Gmail SMTP"]
        POS["hardware/pos_bridge.js\nLocal LPT1 / Cash Drawer Bridge (127.0.0.1:8060)"]
    end

    COV --> ODC
    KDS --> ODC
    MD --> ODC
    ODC --> ULO
    ODC --> UOS
    UOS --> API
    UOS --> OQ
    UOS --> SSOT_P
    OQ --> API
    ULO --> FB
    ULO --> API
    DPU -->|"raw fetch + getAuthHeader"| F_IDX
    SLG -->|"raw fetch /api/staff/pin/verify"| F_IDX

    FB -->|"onSnapshot (Staff Auth)"| FS_ORD
    API -->|"/api/** (Production Hosting Rewrite)"| F_IDX
    API -->|"/api/** (Local Dev Mode)"| S_IDX

    F_IDX --> F_AUTH
    F_IDX --> F_ORD
    F_IDX --> F_SET
    F_ORD --> SSOT_P
    F_ORD --> SSOT_S
    F_ORD --> SSOT_T
    F_ORD --> FS_ORD
    F_ORD --> FS_IDEM
    F_SET --> FS_SEC
    F_TRIG --> FS_ARC
    F_TRIG --> NOTIF
    F_IDX --> GCS

    S_IDX --> S_MW
    S_IDX --> S_ORD
    S_ORD --> SSOT_P
    MD --> POS
```

### Flow Evidence Cross-Reference Table

| Flow Node | Caller `[file:line]` | Callee / Data Target `[file:line]` | Verification Status | Anomaly Found |
|---|---|---|---|---|
| 1. Customer QR Ordering (Pricing & Idempotency) | `src/hooks/useOrderSubmit.ts:L55-L189` (`handlePlaceOrder`) | `functions/src/routes/orders.ts:L144-L237` -> `orders.submit.service.ts:L24-L209` -> `/orders`, `/_idempotency_keys` | `[STATIC_TRACE_ONLY]` + `[VITEST_VERIFIED]` | **None in prod pricing** (100% `@sabay/shared`). Local server `src/server/routes/orders/submit.ts` diverges on HTTP status codes (201 vs 200 idempotency, 403 vs 400 closed, 400 vs 409 sold-out) and ID format (`LM-*` vs `ORD-*`). |
| 2. Staff Auth & Token Expiration | `src/lib/api.ts:L40-L92` (`apiFetch`), `src/lib/offlineQueue.ts:L330-L355` (`processOfflineQueue`) | `functions/src/auth.ts:L192-L217` (`createStaffAuthMiddleware`) -> `/secrets/credentials` | `[STATIC_TRACE_ONLY]` | **P0 BUG**: `auth.ts:L209-L212` returns **HTTP 403** for expired/invalid tokens, while `api.ts:L74-L88` and `offlineQueue.ts:L330-L355` only treat **401** as auth expiration — expired tokens are NOT cleared and queued staff mutations are **discarded**. |
| 3. Staff Real-Time Orders Sync | `src/hooks/useLiveOrders.ts:L111-L246` (`setupRealtimeListener`) | `src/lib/firebase.ts:L86-L194` (`getFirestoreDb`) -> `firestore.rules:L48-L57` (`/orders`) | `[STATIC_TRACE_ONLY]` | Healthy `onSnapshot` (`limit(200)`) with customer guard and legitimate 15s degraded-mode fallback. No `OrderActionsContext` split in `OrderDataContext.tsx:L70-L185`. |
| 4. Manager Settings & Cache Invalidation | `src/context/restaurant/useSettingsAndInventoryActions.ts:L105-L230` | `functions/src/routes/settings.ts:L31-L35,L156-L507` -> `/settings/system` | `[STATIC_TRACE_ONLY]` | Properly invalidates `cachedSettings`, `cachedServicePause`, and `publicBootstrapCache` on every write. |
| 5. Order Soft-Delete & Nightly Archival | `functions/src/routes/orders.ts:L468-L534`, `functions/src/index.ts:L507-L523` | `functions/src/routes/orders/orders.repository.ts:L313-L375`, `functions/src/services/orderArchival.ts:L32-L105` -> `/orders`, `/archived_orders` | `[STATIC_TRACE_ONLY]` | **P0/P1 BUG**: `executeBatchArchiveBeforeDate` (`orders.repository.ts:L349`) sets `status: 'ARCHIVED'`, which is NOT in `TERMINAL_STATUSES` (`orderArchival.ts:L18`) or `VALID_ORDER_STATUSES` (`orderStateMachine.ts:L3`), so nightly archival never migrates those docs to `/archived_orders`. |
| 6. External Notifications & POS Bridge | `functions/src/index.ts:L346-L442` (`onReservationCreated`, `onOrderCreated`), `src/hooks/manager/useManagerPrinterAndBridge.ts` | `functions/src/services/notification.ts`, `hardware/pos_bridge.js` (`127.0.0.1:8060`) | `[STATIC_TRACE_ONLY]` | Idempotency guard (`notifiedAt || notificationSent`) verified in both Firestore triggers. `onOrderCreated` skips dine-in orders to save writes. |

---

## 3. Deliverable B: Duplicate-Code & Legacy-Logic Cleanup List

### Priority P0 — Security & Data Consistency Risks

#### `P0-1` | `RULE_MISMATCH` — Expired Staff Token Returns 403 Instead of 401 (Causes Offline Queue Data Loss)
- **Evidence Location**:
  - `functions/src/auth.ts:L205-L214` (`createStaffAuthMiddleware`)
  - `src/lib/api.ts:L74-L88` (`apiFetch`)
  - `src/lib/offlineQueue.ts:L330-L355` (`processOfflineQueue`)
- **Nature of Problem**: When a staff token expires (8-hour TTL) or is revoked, `createStaffAuthMiddleware` returns **HTTP 403**. However, `apiFetch` only clears stale tokens and dispatches `sabay_auth_expired` on **401**, and `offlineQueue.ts` only pauses the retry queue on **401** — any **403** falls into `L344` (`response.status >= 400 && response.status < 500`) and **permanently discards** queued staff orders/mutations!
- **False-Positive Confirmation**: Verified NOT to be an intentional permission distinction — `functions/src/auth.ts:L209` literally returns message `'安全憑證已過期，請重新輸入 PIN 碼 (Token Expired)'` (an authentication failure, not RBAC authorization).
- **Recommended Cleanup**: Return **HTTP 401** (with `{ code: 'TOKEN_EXPIRED' }`) in `functions/src/auth.ts:L209-L212` for expired/invalid session tokens, keeping 403 strictly for valid-token permission/business-rule rejections.
- **Required Regression Items**: Unit tests for `createStaffAuthMiddleware`, `apiFetch` 401 vs 403 handling, and `offlineQueue` pause-on-expired-token behavior.

#### `P0-2` | `RULE_MISMATCH` — `executeBatchArchiveBeforeDate` Writes Non-Standard `status: 'ARCHIVED'` That Never Migrates to `/archived_orders`
- **Evidence Location**:
  - `functions/src/routes/orders/orders.repository.ts:L347-L353` (`executeBatchArchiveBeforeDate`)
  - `functions/src/services/orderArchival.ts:L18,L49-L54` (`TERMINAL_STATUSES`, `archiveSettledOrders`)
  - `shared/src/utils/orderStateMachine.ts:L3` (`VALID_ORDER_STATUSES`)
  - `firestore.rules:L54`
- **Nature of Problem**: `POST /admin/orders/batch-delete` sets `status: 'ARCHIVED'` on `/orders` documents. Because `'ARCHIVED'` is absent from `TERMINAL_STATUSES` (`['completed', 'paid', 'cancelled']`), `archiveSettledOrdersNightly` never picks them up to migrate to `/archived_orders` and delete from `/orders`.
- **False-Positive Confirmation**: Verified NOT to be a soft-delete compatibility layer — `ARCHIVAL_DESIGN.md` / `orderArchival.ts` expects terminal orders to migrate into `/archived_orders`.
- **Recommended Cleanup**: Either include `'ARCHIVED'` in `orderArchival.ts` `TERMINAL_STATUSES` or have `executeBatchArchiveBeforeDate` migrate directly to `/archived_orders` (matching `archiveSettledOrders`) or set `status: 'cancelled'` + `isDeleted: true`.
- **Required Regression Items**: Unit test verifying `POST /admin/orders/batch-delete` + `archiveSettledOrders` end-to-end archival into `/archived_orders`.

#### `P0-3` | `DUPLICATE_CODE` — Raw Error Objects Leaked via `res.status(500).send(error)` / `details: error` in Production Order Routes
- **Evidence Location**:
  - `functions/src/routes/orders.ts:L135, L144, L251, L273, L286, L298, L310, L332, L354, L386, L403, L433, L525, L593`
  - `functions/src/index.ts:L120-L127` (`sendErrorResponse`)
- **Nature of Problem**: `sendErrorResponse` is injected into `registerOrdersRoutes` specifically to hide internal stack traces and return standardized `{ error, errorId }`, yet 11 catch blocks call `res.status(500).send(error)`, line 386 leaks `details: error`, and lines 251/525 return raw `error.message`.
- **False-Positive Confirmation**: Verified NOT defensive code — it directly contradicts the security error-handling helper already wired into the same file (`L63`, `L109`, `L120`, `L533`).
- **Recommended Cleanup**: Replace all 14 raw error responses with `sendErrorResponse(res, error, '<context>')`.
- **Required Regression Items**: `npm test` + `npm run audit:security`.

---

### Priority P1 — Dual-Track Maintenance Debt & Re-Render Architecture

#### `P1-1` | `DUAL_BACKEND_DRIFT` — Parallel Local Mock Backend (`server.ts` + `src/server/routes/*`) Diverged from Production (`functions/src/routes/*`)
- **Evidence Location**:
  - `server.ts:L1-L352` vs `functions/src/index.ts:L1-L525`
  - `src/server/middleware.ts:L54-L76` vs `functions/src/index.ts:L42-L76` (CORS `*`, relaxed CSP, rate limit 15 vs 20 req/min)
  - `src/server/routes/orders/mutations.ts:L62-L413` vs `functions/src/routes/orders.ts:L240-L535` (missing staff auth on all mutations, hard-delete on `DELETE /api/orders` & `POST /api/orders/bulk-delete`, plaintext PIN check)
  - `src/server/routes/orders/submit.ts:L101,L157,L175,L207` vs `functions/src/routes/orders.ts:L214-L231` (HTTP status & ID format drift)
  - `src/server/routes/images.ts:L13-L45` vs `functions/src/routes/menu/images.routes.ts:L130-L160` (31L exact clone)
  - `src/server/routes/printer.ts:L74-L87` vs `functions/src/routes/printer.ts:L213-L227` (15L exact clone)
- **Nature of Problem**: Local dev (`npm run dev`) runs a completely separate in-memory/disk Express implementation (`src/server/`), causing security fixes, HTTP status codes, and soft-delete semantics tested locally to diverge from Cloud Functions production. Also creates 5 type-only circular imports (`src/server/routes/orders.ts` <-> `orders/*.ts`).
- **False-Positive Confirmation**: `server.ts:L10-L13` explicitly guards against production execution (`process.exit(1)`), and `npm run dev` / Vitest tests may still rely on it. Do **not** delete `server.ts` blindly without checking test imports first.
- **Recommended Cleanup**:
  1. Short-term: Align `src/server/routes/orders/*` auth/soft-delete/status-codes with `functions/src/routes/orders.ts`, and extract `OrderRouteContext` to `src/server/routes/orders/types.ts` to eliminate all 5 `madge` circular dependencies.
  2. Medium-term: Migrate local dev workflow to `npm run dev:emulators` (Firebase Emulator Suite) as primary local backend and shrink `src/server/` to a minimal test harness or shared route adapter.
- **Required Regression Items**: Full `npm test` (421 tests) + `npm run dev:emulators` E2E verification.

#### `P1-2` | `DUPLICATE_CODE` — Intra-Functions Route Duplication (`printer.ts` / `staff.ts`, `bootstrap.ts` / `dishes.routes.ts`)
- **Evidence Location**:
  - `functions/src/routes/printer.ts:L58-L86` <-> `functions/src/routes/staff.ts:L144-L174` (duplicated PIN update + `liveStaffPin: FieldValue.delete()` migration logic, 30L total)
  - `functions/src/routes/bootstrap.ts:L200-L231` <-> `functions/src/routes/menu/dishes.routes.ts:L45-L76` (32L exact clone of menu item normalization)
  - `functions/src/routes/inventory.ts:L3-L21`, `printer.ts:L12-L30`, `staff.ts:L7-L25`, `bootstrap.ts:L33-L47`, `settings.ts:L8-L20`, `orders.ts:L50-L57` (repeated `RouteContext` interface and `get/post/put/del` dual-prefix helper)
- **Nature of Problem**: Maintenance drift when changing dish schema normalization, PIN migration rules, or route mounting helpers.
- **False-Positive Confirmation**: Pure boilerplate duplication; no defensive divergence.
- **Recommended Cleanup**: Extract shared `functions/src/routes/routeHelpers.ts` (`RouteContext`, `createDualPrefixRouter`), `normalizeDishDocument()` helper, and shared `updateStaffPin()` in `functions/src/auth.ts`.
- **Required Regression Items**: `npm --prefix functions run build` + `npm test`.

#### `P1-3` | `GOD_COMPONENT` — `OrderDataContext.tsx` Missing `OrderActionsContext` Separation (Unnecessary Re-Renders)
- **Evidence Location**:
  - `src/context/OrderDataContext.tsx:L70-L185` (`OrderDataProvider`, `useOrderData`)
- **Nature of Problem**: Contrary to README documentation, `OrderDataContext` mixes live `orders` state with 14 action callbacks in one context value. Every Firestore order snapshot invalidates `useMemo` (`L121-L176`) and re-renders every consumer even if it only uses write actions.
- **False-Positive Confirmation**: Verified NOT a defensive pattern; separating state and actions is strictly a render-isolation optimization.
- **Recommended Cleanup**: Split into `OrderStateContext` (`orders`, `offlineQueue`, `isSyncing`, `kdsRole`, etc.) and `OrderActionsContext` (`handlePlaceOrder`, `handleUpdateOrderStatus`, etc.), keeping `useOrderData()` as a backwards-compatible facade while migrating action-only consumers to `useOrderActions()`.
- **Required Regression Items**: `npm test` + `npm run audit:perf`.

---

### Priority P2 — Oversized Components, Dead Files & Documentation Drift

#### `P2-1` | `GOD_COMPONENT` — `ManagerDashboard.tsx` (888 LOC, 67 Props, Unconditional Hook Mounting)
- **Evidence Location**:
  - `src/components/ManagerDashboard.tsx:L42-L143` (67 props, including unused `@deprecated onSendPromoPush` at `L57`)
  - `src/components/ManagerDashboard.tsx:L313-L494` (all 6 domain hooks + `fetchGlobalRules()` mounted unconditionally regardless of `activeSubTab`)
- **Nature of Problem**: While JSX tabs and hooks were extracted, `ManagerDashboard.tsx` remains an 888-line prop-drilling hub that mounts printer, inventory, analytics, menu, and member hooks even when staff only open the `cashier` or `terminal` tab.
- **False-Positive Confirmation**: Audio chime listener (`L217-L237`) and `ErrorBoundary` / `ChunkErrorBoundary` wrappers are legitimate defensive UX and MUST be preserved.
- **Recommended Cleanup**: Move tab-specific hooks down into their respective lazy-loaded tab components (e.g., `useManagerPrinterAndBridge` into `ManagerPrinterTab` / shared store, `useManagerInventoryAndRules` into `ManagerInventoryTab` & `ManagerOptionRulesTab`), remove unused `@deprecated onSendPromoPush` once `StaffPortalContainer.tsx:L149` is updated, and consume contexts/Zustand directly where appropriate.
- **Required Regression Items**: `npm test` + `npm run build` (check `ManagerDashboard-*.js` chunk budget).

#### `P2-2` | `LEGACY_DEAD_CODE` — 2 Confirmed Unused Source Files in `src/`
- **Evidence Location**:
  - `src/components/manager/modals/ManagerModalErrorBoundary.tsx` (0 imports in `src/` and `tests/`)
  - `src/config/features.ts` (0 imports in `src/` and `tests/`)
- **Nature of Problem**: Orphaned files left over from prior refactors.
- **False-Positive Confirmation**: Verified via `knip` + full repo `Select-String` across `src/` and `tests/`. Unlike `hardware/pos_bridge.js`, `functions/src/index.ts`, and `scripts/*` (which are legitimate CLI/runtime entrypoints and MUST NOT be deleted), these two files have zero runtime or build references.
- **Recommended Cleanup**: Delete both files (or wire `ManagerModalErrorBoundary` if intended for modal isolation).
- **Required Regression Items**: `npm run lint` + `npm test` + `npm run build`.

#### `P2-3` | `LEGACY_DEAD_CODE` — Documentation & Metric Drift (`README.md`, Repo About)
- **Evidence Location**:
  - `README.md` (claims 394 tests vs actual **421**; claims 119.42 KB vs actual **118.54 KB**; claims `OrderActionsContext` separation which does not exist yet)
  - GitHub Repo About ("Python based program. Create by Jules AI.")
- **Recommended Cleanup**: Update `README.md` and `ARCHITECTURE.md` after Batches 1–3 with measured metrics, and update GitHub Repo About.

---

### False-Positive Guardrail Verification Log (Confirmed Legitimate — DO NOT DELETE)

| Pattern | Location | Determination |
|---|---|---|
| iOS WebKit `memoryLocalCache()` vs Desktop IndexedDB | `src/lib/firebase.ts:L77-L165` | **KEEP** — prevents iOS Safari/WKWebView IndexedDB lock deadlocks. |
| `setInterval(..., 15000)` in `useLiveOrders.ts` | `src/hooks/useLiveOrders.ts:L202,L222,L240` | **KEEP** — degraded-mode fallback only; explicitly cleared when `onSnapshot` is healthy (`L193-L196`). |
| `fetch('/api/images/upload')` in `DishPhotoUploader.tsx` | `src/components/manager/modals/dish/DishPhotoUploader.tsx:L156-L164` | **KEEP** — uses `getAuthHeader()` and omits `Content-Type` for multipart `FormData`. |
| `hardware/pos_bridge.js` & `scripts/*.cjs` flagged by `knip` | `hardware/pos_bridge.js`, `scripts/*` | **KEEP** — standalone hardware bridge and CLI/emulator audit scripts. |
| `functions/src/index.ts` triggers flagged by `knip` | `functions/src/index.ts:L196-L524` | **KEEP** — Cloud Functions Gen 2 HTTP/Firestore/Scheduler entrypoints. |
| Soft-delete & `archived_orders` flow | `functions/src/routes/orders.ts:L468-L507`, `orderArchival.ts` | **KEEP** — required financial audit trail. |

---

## 4. Deliverable C: Batched Safe Cleanup Plan (Awaiting Approval)

> **Execution Gate**: No code has been modified. Execute **one batch at a time** only after explicit user approval, verifying all acceptance commands after each batch.

### Batch 1 — P0 Security & Data Integrity Fixes (Highest Priority)
- **Scope**:
  1. Fix `P0-1`: Return HTTP `401` for expired/invalid staff tokens in `functions/src/auth.ts` so `apiFetch` and `offlineQueue.ts` pause & re-authenticate instead of discarding queued staff mutations.
  2. Fix `P0-2`: Align `executeBatchArchiveBeforeDate` (`functions/src/routes/orders/orders.repository.ts`) and `orderArchival.ts` so batch-deleted orders migrate cleanly into `/archived_orders`.
  3. Fix `P0-3`: Replace 11 raw `res.status(500).send(error)` calls in `functions/src/routes/orders.ts` with `sendErrorResponse()`.
- **Expected Changed Files**:
  - `functions/src/auth.ts`
  - `functions/src/routes/orders.ts`
  - `functions/src/routes/orders/orders.repository.ts`
  - `functions/src/services/orderArchival.ts`
  - `tests/` (add regression unit tests for 401 token expiry + offlineQueue pause + batch-delete archival)
- **Acceptance Commands**:
  - `npm --prefix functions run build && npm run audit:all`

### Batch 2 — Backend Deduplication & Dual-Track Alignment
- **Scope**:
  1. Extract shared `functions/src/routes/routeHelpers.ts` (`RouteContext`, dual-prefix registrar) and deduplicate `normalizeDishDocument` (`bootstrap.ts` / `dishes.routes.ts`) and `updateStaffPin` (`printer.ts` / `staff.ts`).
  2. Eliminate the 5 circular imports in `src/server/routes/orders/*` by moving `OrderRouteContext` to `src/server/routes/orders/types.ts`.
  3. Align `src/server/routes/orders/*` HTTP status codes, soft-delete behavior, and staff auth checks with `functions/src/routes/orders.ts`.
- **Expected Changed Files**:
  - `functions/src/routes/routeHelpers.ts` (new), `functions/src/routes/{bootstrap,inventory,menu,orders,printer,settings,staff,tables}.ts`, `functions/src/routes/menu/dishes.routes.ts`
  - `src/server/routes/orders/types.ts` (new), `src/server/routes/orders.ts`, `src/server/routes/orders/{queries,submit,mutations,checkout,kds}.ts`
- **Acceptance Commands**:
  - `npm --prefix functions run build && npm run audit:all`
  - `npx madge --circular --extensions ts,tsx,js,jsx --ts-config tsconfig.json src` (expect 0 cycles)

### Batch 3 — Frontend Context Split & `ManagerDashboard` Slimming
- **Scope**:
  1. Split `OrderDataContext.tsx` into `OrderStateContext` + `OrderActionsContext` (`useOrderActions()`), keeping `useOrderData()` backwards-compatible.
  2. Push tab-scoped hooks (`useManagerPrinterAndBridge`, `useManagerInventoryAndRules`, etc.) down from `ManagerDashboard.tsx` into their respective lazy-loaded tabs so `cashier` / `terminal` do not mount admin-only hooks or call `fetchGlobalRules()` on mount.
- **Expected Changed Files**:
  - `src/context/OrderDataContext.tsx`
  - `src/components/ManagerDashboard.tsx`
  - `src/components/manager/{ManagerPrinterTab,ManagerInventoryTab,ManagerOptionRulesTab,ManagerStatsTab}.tsx`
- **Acceptance Commands**:
  - `npm run audit:all` (verify bundle budget & 0 perf regressions)

### Batch 4 — Dead-Code Removal & Documentation Calibration
- **Scope**:
  1. Remove confirmed-unused files (`src/components/manager/modals/ManagerModalErrorBoundary.tsx`, `src/config/features.ts`) and unused `@deprecated onSendPromoPush` prop (if confirmed unused by user).
  2. Calibrate `README.md` and `ARCHITECTURE.md` with real measured test counts, chunk sizes, and actual module layout.
- **Expected Changed Files**:
  - `src/components/manager/modals/ManagerModalErrorBoundary.tsx` (delete)
  - `src/config/features.ts` (delete)
  - `README.md`, `ARCHITECTURE.md`
- **Acceptance Commands**:
  - `npm run audit:all`
