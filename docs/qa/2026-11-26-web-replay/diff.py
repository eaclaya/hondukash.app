#!/usr/bin/env python3
"""Compare the app's queued documents against the web invoices they replay.

Reads queued-*.json (each document as WatermelonDB stored it while still unsynced, keyed by the
web invoice it replays) and the web rows for the day from the local Postgres (web_invoices.php),
then prints one line per document and, under it, every difference.

Keys on (tenant, number): numbering runs per tenant, so FA-2026-0008 is an original on lael and a
replay on demo. Compares only web-raised rows (null sync_key) by the run's user: on 2026-11-26 the
desktop's own replays were pushed into the same day and must not be mistaken for the originals.

Money is compared at four decimals, line by line: subtotal, tax, discount, total, and per line
quantity, unit price, line tax, line discount and line total. That is what the exit code gates
on. What the stored document says about itself (paid or owing, the price list behind a line, the
base price, a typed price) is listed as NOTE lines: a difference there is real but is not money.

Usage: python3 docs/qa/2026-11-26-web-replay/diff.py        (QA_PHP / QA_WEB_ENV as for the dumper)
"""
import json
import os
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
DAY = "2026-11-26"
USER = "eaclaya@gmail.com"
TENANTS = ("smd", "lael", "demo")


def p4(value):
    return None if value is None else round(float(value), 4)


def web_rows():
    dumped = subprocess.run(
        [os.environ.get("QA_PHP", "php"), str(HERE / "web_invoices.php")],
        capture_output=True, text=True, check=True, env={**os.environ, "QA_DAY": DAY},
    )
    return json.loads(dumped.stdout)


def queued_payment(doc):
    raw = doc.get("payment_json")
    return json.loads(raw) if raw else None


def money(queued, web):
    diffs = []
    for field, ours, theirs in (
        ("subtotal", queued["subtotal"], web["subtotal"]),
        ("tax", queued["tax_amount"], web["tax_amount"]),
        ("discount", queued["discount_amount"], web["discount_amount"]),
        ("total", queued["total"], web["total"]),
    ):
        if p4(ours) != p4(theirs):
            diffs.append(f"{field} {p4(ours)} vs web {p4(theirs)}")
    if len(queued["items"]) != len(web["_items"]):
        diffs.append(f'line count {len(queued["items"])} vs web {len(web["_items"])}')
    for ours, theirs in zip(queued["items"], web["_items"]):
        if ours["sku"] != theirs["sku"]:
            diffs.append(f'line sku {ours["sku"]} vs web {theirs["sku"]}')
            continue
        for label, a, b in (
            ("qty", ours["quantity"], theirs["quantity"]),
            ("unit", ours["unit_price"], theirs["unit_price"]),
            ("tax", ours["tax_amount"], theirs["tax_amount"]),
            ("discount", ours["discount_amount"], theirs["discount_amount"]),
            ("total", ours["total"], theirs["total"]),
        ):
            if p4(a) != p4(b):
                diffs.append(f'{ours["sku"]} {label} {p4(a)} vs web {p4(b)}')
    return diffs


def stored(queued, web):
    notes = []
    pay = queued_payment(queued)
    web_paid = sum(float(p["amount"]) for p in web["_payments"])
    ours_paid = float(pay["amount"]) if pay else 0.0
    if p4(ours_paid) != p4(web_paid):
        notes.append(f"paid {ours_paid:.2f} (balance {float(queued['total']) - ours_paid:.2f}) vs web paid {web_paid:.2f} "
                     f"(status {web['status']}, balance {p4(web['balance'])})")
    web_methods = sorted(p["method"] for p in web["_payments"])
    ours_methods = [pay["method"]] if pay else []
    if ours_methods != web_methods:
        notes.append(f"payment method {ours_methods or 'none'} vs web {web_methods or 'none'}")
    if queued.get("price_list_id") != web.get("price_list_id"):
        notes.append(f"document price_list_id {queued.get('price_list_id')} vs web {web.get('price_list_id')}")
    for ours, theirs in zip(queued["items"], web["_items"]):
        if ours.get("price_list_id") != theirs.get("price_list_id"):
            notes.append(f'{ours["sku"]} line price_list_id {ours.get("price_list_id")} vs web {theirs.get("price_list_id")}')
        if p4(ours.get("base_unit_price")) != p4(theirs.get("base_unit_price")):
            notes.append(f'{ours["sku"]} base_unit_price {p4(ours.get("base_unit_price"))} vs web {p4(theirs.get("base_unit_price"))}')
        if bool(ours.get("price_overridden")) != bool(theirs.get("price_overridden")):
            notes.append(f'{ours["sku"]} price_overridden {ours.get("price_overridden")} vs web {theirs.get("price_overridden")}')
    return notes


def main():
    web = web_rows()
    money_diffs, compared, rows = [], 0, []

    for tenant in TENANTS:
        raised = [i for i in web[tenant]["invoices"] if i["sync_key"] is None and i["_user"] == USER]
        print(f"{tenant}: {len(web[tenant]['invoices'])} rows on {DAY}, {len(raised)} raised on the web by {USER}")
        by_key = {(tenant, i["invoice_number"]): i for i in raised}
        doc = json.loads((HERE / f"queued-{tenant}.json").read_text())
        for queued in doc["documents"]:
            key = (tenant, queued["replays"])
            original = by_key.get(key)
            if original is None:
                print(f"GONE {tenant:5} {queued['replays']:20} no web-raised invoice with that number on {DAY}")
                money_diffs.append(key)
                continue
            if queued.get("server_id") is not None:
                print(f"PUSHED {tenant} {queued['replays']}: the queued document has a server id — it left the device")
                money_diffs.append(key)
            diffs, notes = money(queued, original), stored(queued, original)
            compared += 1
            mark = "OK  " if not diffs else "DIFF"
            print(f"{mark} {tenant:5} {queued['replays']:20} -> {queued['id']}  total {p4(queued['total']):>9} "
                  f"(web {p4(original['total']):>9})  tax {p4(queued['tax_amount'])}")
            for d in diffs:
                print(f"       - {d}")
            for n in notes:
                print(f"       NOTE {n}")
            if diffs:
                money_diffs.append(key)
            rows.append((tenant, queued["replays"], queued["id"], queued["total"], not diffs, notes))

    print()
    print(f"{compared} documents compared")
    if money_diffs:
        print("money differs on: " + ", ".join(f"{t} {n}" for t, n in money_diffs))
        return 1
    print("money and lines identical on all; NOTE lines are stored-document differences, not money")
    return 0


if __name__ == "__main__":
    sys.exit(main())
