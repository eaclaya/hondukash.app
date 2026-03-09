import { schemaMigrations, addColumns } from '@nozbe/watermelondb/Schema/migrations'

export default schemaMigrations({
  migrations: [
    {
      toVersion: 5,
      steps: [
        addColumns({
          table: 'clients',
          columns: [
            { name: 'created_at', type: 'number', isOptional: true },
            { name: 'updated_at', type: 'number', isOptional: true },
          ],
        }),
        addColumns({
          table: 'products',
          columns: [
            { name: 'created_at', type: 'number', isOptional: true },
            { name: 'updated_at', type: 'number', isOptional: true },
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
