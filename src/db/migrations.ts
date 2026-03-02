import { schemaMigrations } from '@nozbe/watermelondb/Schema/migrations'

// Destructive reset to v2 — no migration path needed.
// Users must reinstall the app.
export default schemaMigrations({
  migrations: [],
})
