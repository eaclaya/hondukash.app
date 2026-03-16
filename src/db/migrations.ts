import { schemaMigrations, addColumns } from '@nozbe/watermelondb/Schema/migrations'

export default schemaMigrations({
  migrations: [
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
