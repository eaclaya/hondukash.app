# Replaying a day of web invoices on the app, offline

2026-11-26. The ten invoices `eaclaya@gmail.com` rang on the Hondukash web app that day, replayed
through this app **offline**, as the same user, against the same three local tenants. The desktop
till went through the same run first (`hondukash.desktop/qa/2026-11-26-web-replay/`); the carts here
are its carts, not re-derived from the catalogue.

**On money, on all ten: identical to the web, line by line, at four decimals.** All ten are still
queued: nothing reached a tenant (the day's row counts were 4 / 10 / 7 before the run and after it).

The stored documents differ from the web's in four ways, none of them a figure. Three are the
divergences the desktop already has, and mobile agrees with the desktop on each. The fourth is
mobile's own: the line's `base_unit_price`.

## What was replayed

| Tenant | Web invoice | Queued document | Total | Money | Stored document |
|---|---|---|---|---|---|
| smd | `0001-0002-00001000` | `uinhgQzVQQuGK8Wr` | 733.00 | match | paid 733.00 where the web is `partial`, 500.00 paid (1); base price (4) |
| smd | `0001-0002-00001001` | `5OvOUwssSCXLhYsU` | 6,445.00 | match | lines carry no list where the web stamps `Distribuidor A` on each (3); base price (4) |
| lael | `FA-2026-0008` | `aOkOC91ILqlQVCGS` | 2,301.00 | match | `Taller` on the document, not the lines (3); base price (4) |
| lael | `FA-2026-0009` | `AIP7wvcG5qS0dbal` | 2,125.00 | match | as above (3, 4) |
| lael | `FA-2026-0010` | `vD8yyWt30yl8r4PB` | 2,125.00 | match | as above (3, 4) |
| lael | `FA-2026-0011` | `8U2vJjSx2C8NjVLX` | 2,901.00 | match | as above (3, 4) |
| lael | `FA-2026-0012` | `PM5Kx3cMTKQXW1NK` | 1,924.00 | match | as above (3, 4) |
| demo | `FA-2026-0004` | `ryrXO57bKxwZeDyV` | 707.25 | match | paid in cash where the web left it owing (2) |
| demo | `FA-2026-0005` | `Vp6UwG6St64VP41d` | 925.00 | match | typed prices: base price is the typed net, not 145.00 / 35.00 (4) |
| demo | `FA-2026-0006` | `W21xGcarWd6LbPH8` | 977.50 | match | identical |

`queued-*.json` hold the documents exactly as WatermelonDB stored them (`_status: created`, no
`server_id`), each with `replays` naming the web invoice. The lael five were saved unpaid, with no
method and no account, exactly like the web rows: this user holds no `invoices:add_payment` there.
demo `FA-2026-0005` and `FA-2026-0006` were paid by bank transfer and credit card into `Bancos`, as on
the web; `FA-2026-0004` was paid in cash into `CAJA-001`'s deposit account (`Caja`), and all three
carry the open session `01a21895…`. The smd pair went into the same cash account the web used.

demo `FA-2026-0003` is not here: it was raised by `admin@hondukash.com`.

## The three divergences the desktop already has

**(1) The counter cannot take a partial cash tender (desktop D6). Mobile agrees with the desktop.**
Tendering 500.00 against 733.00 on smd `0001-0002-00001000` shows *Falta L 233.00* and Guardar saves
nothing (`tenderProblem`, `create.tsx` `handleSave`). Rung again with 733.00 tendered, so the queued
document is paid in full where the web row is `partial` with 233.00 owing. The plan lists it as not
done (Phase 5 notes), and so does the checklist's known gaps.

**(2) A cashier who can collect cannot save a cash sale unpaid (desktop D8). Mobile agrees with the desktop.**
On demo, where this user holds `invoices:add_payment`, the confirm step offers a method, an account
and the cash field, and nothing else. Guardar with nothing tendered saves nothing, so `FA-2026-0004`
could only be rung collected. On lael the unpaid save happens, for the same reason as on the
desktop: the right is missing, so the payment step is hidden (plan 2.2).

**(3) The line does not remember its price list (desktop P12). Mobile agrees with the desktop.**
Where the list is inherited from the client (lael, `Taller`) or picked for the whole document (smd
`0001-0002-00001001`, `Distribuidor A`), the app stamps the document's `price_list_id` and leaves
every line's null; the web does the opposite. A list picked per line (smd `0001-0002-00001000`) is
stored on the line by both, identically. `price_list_id` on the line is only the seller's per-line
override (`invoice-draft.ts`, `create.tsx` writes `item.priceListId`, never `sourcePriceListId`), and
`push.ts` sends it as stored, so the pushed rows would read as priced from no list.

## Found on mobile only

**(4) `base_unit_price` is the priced unit, not the catalogue price, on the device only.** The web
stores the product's catalogue `base_price` (smd `V001AW68`: unit 1,273.913, base 1,347.8261); the
app stored the unit price again (`invoice-draft.ts` set `baseUnitPrice: line.unit_price`, and for a
typed line `line.unitPrice`). Money is untouched. The tenant database was never affected: the sync
push (`AppSyncService`) ignores the figure the device sends and stores `products.base_price`, like
the web save. So the wrong value lived only in the app's own row. **Fixed after the run**: a line
now takes `base_unit_price` from the product's `base_price` when it is added, and no reprice or
typed price changes it (`src/stores/invoice-draft.test.ts`). On every web-raised line of the day,
the web's `base_unit_price` equals the product's `base_price`.

## How it was driven, and what it cost to get there

- **Web, three origins, one Metro.** `smd.localhost:8081`, `lael.localhost:8081`,
  `demo.localhost:8081` in the Claude browser pane: three IndexedDB databases, three queues, no tenant
  switch. A tenant switch in one origin would have cost the queue: `claimLocalDataFor` resets the
  database when the account changes.
- **The iOS simulator could not reach the local tenants.** The dev client's ATS allows only local
  networking (`.local`, unqualified names, IPs), not `*.hondukash.test`, and the tenants serve no
  https. Getting there needs a dev build with an ATS exception, or Herd's CA in the simulator.
- **The web target did not compile.** On web, Babel ran the legacy decorators before stripping
  TypeScript, and every WatermelonDB model with `@field(...) x!: T` failed. `babel.config.js` now
  strips TypeScript first and lowers class fields after the decorators, **on web only**; native keeps
  its order. This also unblocks `npm run desktop:dev`, which bundles the same web target.
- **The company step only reaches production.** A code becomes `https://<code>.hondukash.com`, and the
  field accepts nothing but a code. A dev build now reads `EXPO_PUBLIC_DEV_TENANT_ORIGIN`
  (`http://{code}.hondukash.test`, set in the git-ignored `.env.local`); a release build ignores it.
  The bundle was checked for the template before any password was typed.
- **Carts through a dev bridge, saves through the screen.** `src/lib/qa_bridge.ts` hands the app's own
  stores to the page as `globalThis.__hk` under `__DEV__`. Each cart was composed by the run's script
  with the screen's own calls: the client step's three calls verbatim (`setClient`, the client's list
  through `setInvoicePriceList`, `nextStep`), `addLine` per line, `setItemPriceList` /
  `setInvoicePriceList` for the picked lists. The rest was the real UI: the Revisar / Confirmar /
  Guardar buttons, the cash field, the payment-method picker, and both typed prices on `FA-2026-0005`
  (typed as 150 and 35 in *Precio con impuesto*). Every save ran `handleSave` with its guards. Each
  sale started from a reloaded `/invoices/create`, so the screen mounted fresh every time.
- **Offline.** The override was forced `false` from module load for the run (and reverted after the
  app was closed), so no reload could bring the app online. That was not enough by itself:
  `runSync()` never read the override, and pull-to-refresh, *Reintentar envío*, the invoice and client
  actions and the collections screen all call it directly. `src/sync/engine.ts` now refuses
  `runSync` and `forceFullResync` while the override is forced off. The override was re-checked
  before every save, and the tenant row counts after each tenant.
- demo's `CAJA-001` session `01a21895-b801-7217-ae96-85b4c1812194` was still open (0.00 float) and was
  the user's own session at checkout; no register was opened.

## What could not be reached, or was taken on trust

- **Not the native app.** This ran the app's web target (LokiJS on IndexedDB), the same screens,
  stores and engine as iOS but not the SQLite adapter. A native replay needs the ATS change above.
- **The client and the lines were set by script, not tapped.** The calls are the screen's own, but
  the client search list, the product search and the quantity modal (with its stock check) were not
  exercised. Stock was read and was ample for every line.
- **"Offline" stops pushes, not reads.** The HTTP client does not read the override: the register
  status and the config were fetched from the server while forced offline. Nothing was written.
- **What the server would store from these documents** was not checked by pushing, by design. (3)
  assumes the push stores the line's `price_list_id` as sent, which is what the desktop run
  observed. For (4) the server code was read instead: the push stores the catalogue price whatever
  the device sends.
- **A refusal on web is silent.** `Alert.alert` is a no-op in react-native-web, so the two refused
  saves (1, 2) were read from the screen (*Falta L 233.00*) and from no new row, not from a message.
  On a phone they show an alert.

## The queues are still in the browser pane

The ten documents live in the Claude browser pane's site data for `smd.localhost:8081`,
`lael.localhost:8081` and `demo.localhost:8081`. With the override back to `null`, opening one of
those origins with Metro running would sync it and **push that tenant's documents**. To keep them,
leave those origins closed; to drop them, clear their site data. `queued-*.json` is the record.

## Reproducing the comparison

```bash
python3 docs/qa/2026-11-26-web-replay/diff.py
```

It dumps the day from the local Postgres (`web_invoices.php`), keeps the rows the web raised
(`sync_key` null) for this user, keys on (tenant, number), and compares each queued document: money
and lines at four decimals (the exit code), stored-document differences as `NOTE` lines.
