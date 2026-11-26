import { schemaMigrations, addColumns } from '@nozbe/watermelondb/Schema/migrations'

export default schemaMigrations({
  migrations: [
    {
      // The register a sale claims for its cash, and when it was made on the device.
      toVersion: 13,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [
            { name: 'cash_session_id', type: 'string', isOptional: true },
            { name: 'occurred_at', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      // The sale type a sale is filed under, and which lines carry a price the seller typed.
      toVersion: 12,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [{ name: 'invoice_type_id', type: 'string', isOptional: true }],
        }),
        addColumns({
          table: 'invoice_items',
          columns: [{ name: 'price_overridden', type: 'boolean', isOptional: true }],
        }),
        addColumns({
          table: 'quote_items',
          columns: [{ name: 'price_overridden', type: 'boolean', isOptional: true }],
        }),
      ],
    },
    {
      // Push outcomes the device keeps: a refused quote or client and why, a client still
      // pending approval, and the fiscal sequence (CAI) a sale was numbered from.
      toVersion: 11,
      steps: [
        addColumns({
          table: 'clients',
          columns: [
            { name: 'approval_status', type: 'string', isOptional: true },
            { name: 'sync_error_json', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'quotes',
          columns: [{ name: 'sync_error_json', type: 'string', isOptional: true }],
        }),
        addColumns({
          table: 'invoices',
          columns: [{ name: 'sequence_json', type: 'string', isOptional: true }],
        }),
      ],
    },
    {
      // A quote line tells the push which part of its discount was typed (the rest came from
      // rules); without it the whole discount counts as typed and needs invoices:apply_discount.
      toVersion: 10,
      steps: [
        addColumns({
          table: 'quotes',
          columns: [
            { name: 'price_list_id', type: 'string', isOptional: true },
            { name: 'discount_amount', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'quote_items',
          columns: [
            { name: 'manual_discount_type', type: 'string', isOptional: true },
            { name: 'manual_discount_value', type: 'number', isOptional: true },
            { name: 'price_list_id', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      // Pricing-engine inputs (tags, tax exemptions) and the client credit standing the checkout
      // contract asks a device to check. Existing rows get them on the full pull the sync engine
      // runs once after this migration (FULL_PULL_SCHEMA in src/sync/engine.ts).
      toVersion: 9,
      steps: [
        addColumns({
          table: 'products',
          columns: [{ name: 'tags_json', type: 'string', isOptional: true }],
        }),
        addColumns({
          table: 'clients',
          columns: [
            { name: 'tags_json', type: 'string', isOptional: true },
            { name: 'parent_id', type: 'string', isOptional: true },
            { name: 'credit_limit', type: 'number', isOptional: true },
            { name: 'credit_allowed', type: 'boolean', isOptional: true },
            { name: 'is_walk_in', type: 'boolean', isOptional: true },
            { name: 'is_preselected', type: 'boolean', isOptional: true },
            { name: 'salesman_type', type: 'string', isOptional: true },
            { name: 'field_rep_ids_json', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'tax_rates',
          columns: [
            { name: 'compound', type: 'boolean', isOptional: true },
            { name: 'rules_json', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 8,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [
            { name: 'server_created_at', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'quotes',
          columns: [
            { name: 'server_created_at', type: 'number', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 7,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [
            { name: 'price_list_id', type: 'string', isOptional: true },
          ],
        }),
        addColumns({
          table: 'invoice_items',
          columns: [
            { name: 'price_list_id', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 6,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [
            { name: 'payment_json', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 5,
      steps: [
        addColumns({
          table: 'clients',
          columns: [
            { name: 'server_created_at', type: 'number', isOptional: true },
            { name: 'server_updated_at', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'products',
          columns: [
            { name: 'server_created_at', type: 'number', isOptional: true },
            { name: 'server_updated_at', type: 'number', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 4,
      steps: [
        addColumns({
          table: 'invoices',
          columns: [
            { name: 'sync_error_json', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
    {
      toVersion: 3,
      steps: [
        addColumns({
          table: 'products',
          columns: [
            { name: 'images_json', type: 'string', isOptional: true },
          ],
        }),
      ],
    },
  ],
})
