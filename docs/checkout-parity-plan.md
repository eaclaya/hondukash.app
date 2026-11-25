# Mobile checkout parity plan

Source: web repo `docs/checkout-contract.md` (branch `fix/checkout-parity`, 2026-11-23). Gap analysis
of the mobile app (`main` at `8a18cc3`) done 2026-11-24 against contract Parts 0, A–E.
One phase at a time, reviewed before the next. Each money fix ships with a test.

`C` = `src/app/(tabs)/invoices/create.tsx`. "fe3b54f" = the unmerged commit on `feat/app-cash-registers`
("keep unsynced sales safe"), which already closes some gaps.

## Phase 0 — Foundation (blocks everything else)

- [x] 0.1 Merge fe3b54f into main: `client_uuid` on invoice/quote push, rethrow on failed push (on `main`
      a network/5xx error marks the sale synced → **sale lost**), 401 keeps local data, logout guard,
      cents settlement. **But** revert its discount rounding to 4 decimals (decision 6; it makes
      Ex 1b and the `GT*` scenarios one cent off).
- [x] 0.2 Stop gating sales on `features.app_invoices_enabled` / `app_quotes_enabled`
      (`src/hooks/useFeatureAccess.ts:20-26`, `src/shared/utils/permissions.ts:32-46`). Web
      `fix/checkout-parity` stops sending them → once it ships, **the app can't sell at all**.
      Gate on `invoices:create` / `quotes:create` only. Must ship before or with the web branch.
- [x] 0.3 Add a test runner (jest-expo or vitest) and vendor the desktop's
      `parity_scenarios.json` (120 scenarios, `hondukash.desktop/resources/js/lib/__fixtures__/`).
      Done: vitest (`npm test`), fixture in `src/shared/pricing/__fixtures__/`, contract worked examples
      pinned in `src/shared/utils/calculations.test.ts`. The scenario replay comes with 1.1 / 1.5.

## Phase 1 — Wrong money

- [x] 1.1 Replace `src/shared/utils/calculations.ts` with the desktop's `money.ts`,
      `pricing_calculator.ts`, `line_discounts.ts` (self-contained) + one adapter from WatermelonDB rows.
      Re-price the whole cart on every change, like the web preview. Closes:
      - rule discounts counted twice on push (`C:386-401`; Ex 2 books 180 instead of 190)
      - document rounding (Ex 3 off by 1–2 cents), `gross_subtotal`
      - `fixed_amount` tax charged as a percentage (`calculations.ts:33` checks `'fixed'`)
      - a price list with no row applies `default_discount` instead of falling through
      - rules + manual discount not combined or capped at the line; volume rules not re-run on qty change
      - special_price recorded as a discount; non-stackable semantics; priority/id tiebreak
      - fixed rules not netted under tax-inclusive; `tax_inclusive_pricing` default must be `true`
- [x] 1.2 Cost floor: net cost (`accounting.recoverable_purchase_tax`), lifted by
      `invoices:sell_below_cost` (today wrongly `apply_deep_discount`, `C:786`).
- [~] 1.3 Rule context: sync product tags/attributes, client tags/type, tax-rate `rules` (exemptions),
      rule `store_ids` / `payment_types`; validity on the tenant calendar.
      Done: schema v9 stores product and client tags, tax-rate `compound` / `rules` (plus the client
      credit fields Phase 2 needs); one full pull after the upgrade fills existing rows.
      Open: `store_ids` / `payment_types` (the desktop engine ignores them too). Rule validity matches
      the **server**, which treats `valid_to` as 00:00 of that day, so a rule never runs on its last
      day (fixture C13 records it). That is a web fix in `PricingRule::isValidAt`, not a device one.
- [x] 1.4 Cash tendered: a cash sale pushes `amount = total` even with 0 / short cash
      (`C:1625-1628`) → recorded fully paid. Require tendered ≥ total (or real partial amount);
      `cash_tendered = 0` for non-cash; show change, not a negative "balance".
- [x] 1.5 Parity test green on all 120 scenarios.

Phase 1 notes: the engine is `src/shared/pricing/` (verbatim desktop copy, `f3dabab`), fed by
`catalogue.ts` and kept on the draft by `usePricingEngine`; the draft re-prices the whole cart on every
change. The engine always takes recoverable tax out of the stored cost, as the desktop and the fixture
do; `accounting.recoverable_purchase_tax` is not read yet. The old pricing helpers in
`src/shared/utils/calculations.ts` are no longer used by the sale screen.

## Phase 2 — Sales the server refuses (`rejected` / `invalid`)

- [x] 2.1 Business date: `issue_date` is UTC (`src/shared/utils/index.ts:28`), `due_date` local →
      after 18:00 Tegucigalpa a 30-day term is 29 → `credit_days_invalid`. Date from
      `config.accounting.today` / `timezone`.
- [x] 2.2 Hide the payment step without `invoices:add_payment`; push unpaid (`C:1222`).
- [x] 2.3 Filter deposit accounts by method (`payments.methods[].account_ids`), re-pick on method change
      (card/check keeps a cash account today, `C:1235-1247`).
- [x] 2.4 Credit terms from `config.invoices.credit` (terms, default, maxTerm, exactDueDate) instead of
      hard-coded `[15,30,45,60,90]` (`C:572`); hide credit without `invoices:set_payment_type`; lock to the
      default without `invoices:set_credit_days`; clear `dueDate` when switching to cash.
- [x] 2.5 Client columns (schema migration): `credit_limit`, `credit_allowed`, `parent_id`, `is_walk_in`,
      `is_preselected`, `salesman_type`, `field_rep_ids`, `tags`. Offline credit checks: phone + address,
      `credit_allowed` on the billing client when `requiresAuthorization`, limit (null/0/neg = unlimited).
- [x] 2.6 Hide manual discount controls without `invoices:apply_discount`; threshold over the whole line
      discount (rules included), tolerance 0.0001.
- [x] 2.7 Quote push: send `manual_discount_type` / `manual_discount_value` (columns missing on
      `quote_items`) and `price_list_id`.
- [x] 2.8 Picker hides inactive clients; quick-create doesn't force active; hold invoices of `pending`
      clients (`approval_statuses` in the push response).
      Done: the picker hides inactive clients. Moved to 3.1: reading `approval_statuses` and holding a
      pending client's sales (it needs the push-result handling). A client created on the device stays
      active locally so it can be sold to at once; the server decides approval.

Phase 2 notes: credit rules are `src/shared/checkout/credit.ts`, dates `businessDate.ts`, payment
accounts `src/shared/utils/payments.ts`, all with tests. The review step hides credit without
`invoices:set_payment_type`, greys it out with the reason when the client cannot buy on credit, and
offers only the default term without `invoices:set_credit_days`. Rule discounts show by rule name, apart
from the seller's own discount. `exactDueDate` still offers only the listed terms (a subset of what it
allows). The limit check uses the synced `balance`, which may count other stores (contract B §6.3).

## Phase 3 — Sync robustness

- [x] 3.1 Keep `errors[].code` / `retryable`: park `invalid` / `rejected` sales for the user (today every
      error re-dirties the record and re-pushes forever); retry `server` / `register_required`;
      translated messages instead of raw JSON (`[id].tsx:419-433`).
- [x] 3.2 `client_uuid` on client push (a retry duplicates the client; fe3b54f doesn't cover it).
- [x] 3.3 Block edit/delete of documents with a `server_id`: the server ignores `updated` / `deleted`,
      the device shows them synced and the money diverges. Never re-embed a payment on edit.
- [x] 3.4 Send `applied_rules` (array), not `applied_rules_json`; send `local_draft_number`.
- [x] 3.5 `GET /config?store_id=`; refresh permissions from `config.user`; call `auth/refresh`.
- [~] 3.6 Store push-response `sequence` (CAI, range, limit date — print/share), `payment`, `register`,
      `warnings`; drop stale types (price-list `discount_type`, `default_discount`, `StoreInfo.address`).

Phase 3 notes: `src/sync/syncState.ts` (tested) keeps each refusal as `{code, retryable, errors}`.
`invalid` / `rejected` park the document (not pushed until edited or "Reintentar envío"); `server` /
`register_required` retry. Every unsent invoice and quote is offered on each sync, not only dirty
ones, so a sale held for a pending client goes out once the pull shows it active. Refused quotes and
clients are now kept with their error (they were dropped). Schema v11: client `approval_status` /
`sync_error_json`, quote `sync_error_json`, invoice `sequence_json` (shown as CAI on the detail).
Config is read per store and its permissions replace the login's; the token renews weekly.
Open from 3.6: push `warnings` and the `payment` / `register` blocks are only logged, not shown.

## Phase 4 — Checkout features

- [x] 4.1 Invoice types: picker from `config.invoices.types`, send `invoice_type_id`, apply the type's
      defaults (price list, payment type, credit days), gate stock/credit/payment on the type flags.
- [x] 4.2 Salesman: off when disabled; forced to self without `invoices:change_salesman`; preselect from
      client only if in `salesmen[]`, else `default_for_current_user`; send `salesman_type: 'user'`.
      Hide salesman/price-list on client quick-create (server drops them).
- [x] 4.3 Stock check: Σ qty per product ≤ `quantity − reserved_quantity`, types with `stock_at_creation`.
- [x] 4.4 Walk-in / preselected default client; typed name (cash only, `client_name`).
- [x] 4.5 Typed price with `invoices:edit_price` (`netFromGross`, skip rules); line "Detalle" option.

Phase 4 notes: rules in `src/shared/checkout/` (`invoiceTypes`, `salesman`, `stock`, `typedPrice`,
tested). Sale types show as chips only when the config lists more than one (web `main` sends none
yet); picking one applies its price list, payment type and term and is pushed as `invoice_type_id`.
The salesman follows the client unless the user lacks `invoices:change_salesman`; sent with
`salesman_type: 'user'`. Stock is on hand less reserved, across the cart, only for types that take
stock at creation (never quotes). The preselected client starts each new sale; a walk-in client takes
a typed name (`client_name`, which also blocks credit). A typed price (with tax under tax-inclusive)
is stored net rounded up, skips rules and lists, and is refused below cost without
`invoices:sell_below_cost` (schema v12: `invoice_type_id`, `price_overridden`). Line "Detalle" sends
`__none__`. Not done: hiding salesman/price-list on client quick-create (the server drops them).

## Phase 5 — Cash register and collecting later

- [x] 5.1 `GET /api/v1/register`: block selling when on duty without own session; cash only into an open
      register; `require_open_register`; `features.cash_management`.
- [x] 5.2 Open / blind close screens (`cash_management:open_session` / `close_session`).
- [x] 5.3 Send `cash_session_id`, `occurred_at`; cash account = drawer's deposit account.
- [x] 5.4 Collect later: `GET /sync/pending-collections` list, "Registrar pago" on a synced invoice
      (`POST /sync/invoice-payments`), partial payments, split tenders.

Phase 5 notes: `src/api/register.ts`, `src/stores/register.ts` and the rules in
`src/shared/checkout/register.ts` (tested). Settings → Caja opens a register (idempotent on
`client_uuid`) and closes the user's own with a blind count; Settings → Por cobrar lists the store's
unpaid cash sales and collects one (online, `invoice-payments`, `client_uuid`). At checkout an on-duty
user without an open register cannot save an invoice; cash is offered only with an open register in
the store and goes into the user's own, the only one, or the one picked; cash posts to the register's
deposit account; `require_open_register` blocks cash invoices with none open. Sales push
`cash_session_id` and `occurred_at` (schema v13). The register status is read when the sale screen or
settings open; offline, the last one read applies. Not done: partial payments and split tenders at the
counter (a sale takes the whole total or nothing; the till collects the rest), and showing push
`warnings` (cash filed under review).

## Needs the server first

- Custom fields and invoice attributes (the push ignores them).
- Financed credits (prima / approval) stay web-only; just push `payment_type = credit`.
