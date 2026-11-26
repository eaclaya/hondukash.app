<?php
/**
 * Dump the invoices of one day from the local web Postgres, with lines and payments, for diff.py.
 *
 * Adapted from hondukash.desktop/qa/2026-11-26-web-replay/web_invoices.php. It adds what the
 * comparison needs to keep the day honest: `sync_key` (null on a row the web raised, the queued
 * document's id on a row a device pushed) and the payments, so status and tender compare too.
 *
 * Usage: QA_DAY=2026-11-26 php docs/qa/2026-11-26-web-replay/web_invoices.php > web.json
 *        QA_WEB_ENV=<path to the web repo's .env>   (default ~/Herd/hondukash/.env)
 */
$envPath = getenv('QA_WEB_ENV') ?: getenv('HOME').'/Herd/hondukash/.env';
$env = [];
foreach (file($envPath) as $line) {
    if (preg_match('/^([A-Z0-9_]+)=(.*)$/', trim($line), $m)) { $env[$m[1]] = trim($m[2], "\"'"); }
}
$pdo = new PDO(
    "pgsql:host={$env['DB_HOST']};port={$env['DB_PORT']};dbname={$env['DB_DATABASE']}",
    $env['DB_USERNAME'],
    $env['DB_PASSWORD'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$day = getenv('QA_DAY') ?: '2026-11-26';
$tenants = [
    'smd' => '72d8a9b6-aa98-45f0-be55-325cbb33d93b',
    'lael' => 'bd1d6183-f41d-4f3d-a92a-3c9f8500a9c6',
    'demo' => 'c60e28f1-1505-4531-9d48-95eeaebac989',
];

$out = [];
foreach ($tenants as $name => $id) {
    $s = 'tenant'.$id;
    $q = $pdo->prepare(
        "SELECT i.id, i.invoice_number, i.status, i.payment_type, i.subtotal, i.tax_amount, i.total, i.balance,
                i.discount_amount, i.price_list_id, i.client_id, i.store_id, i.sync_key, i.created_at, u.email AS _user
         FROM \"{$s}\".invoices i LEFT JOIN \"{$s}\".users u ON u.id = i.user_id
         WHERE i.created_at >= :from AND i.created_at < (:to::date + 1)
         ORDER BY i.created_at"
    );
    $q->execute(['from' => $day, 'to' => $day]);
    $invoices = $q->fetchAll(PDO::FETCH_ASSOC);

    $items = $pdo->prepare(
        "SELECT sku, quantity, unit_price, base_unit_price, discount_amount, tax_amount, tax_rate, total,
                price_list_id, price_overridden
         FROM \"{$s}\".invoice_items WHERE invoice_id = :id ORDER BY created_at"
    );
    $payments = $pdo->prepare(
        "SELECT method, amount, account_id, reference_number, payment_details
         FROM \"{$s}\".payments WHERE payable_id = :id AND reversed_at IS NULL ORDER BY created_at"
    );
    foreach ($invoices as &$invoice) {
        $items->execute(['id' => $invoice['id']]);
        $invoice['_items'] = $items->fetchAll(PDO::FETCH_ASSOC);
        $payments->execute(['id' => $invoice['id']]);
        $invoice['_payments'] = $payments->fetchAll(PDO::FETCH_ASSOC);
    }
    $out[$name] = ['tenant_id' => $id, 'invoices' => $invoices];
}

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), PHP_EOL;
