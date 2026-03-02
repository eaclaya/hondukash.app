import { Database } from '@nozbe/watermelondb'
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite'
import schema from './schema'
import { models } from './models'

const adapter = new SQLiteAdapter({
  schema,
  // No migrations — prototype uses destructive reset on schema change
  jsi: true,
  onSetUpError: (error) => {
    console.error('Database setup error:', error)
  },
})

export const database = new Database({
  adapter,
  modelClasses: models,
})
