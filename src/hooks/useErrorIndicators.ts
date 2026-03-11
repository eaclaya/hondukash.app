import { useState, useEffect } from 'react'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import type Invoice from '@/db/models/Invoice'

/**
 * Observes sync error counts for tab badge indicators.
 * Invoices: records with non-null sync_error_json
 * (Clients/quotes don't have sync_error_json, so no error indicator for them currently)
 */
export function useErrorIndicators() {
  const [invoiceErrors, setInvoiceErrors] = useState(0)

  useEffect(() => {
    const sub = database
      .get<Invoice>('invoices')
      .query(Q.where('sync_error_json', Q.notEq(null)))
      .observeCount()
      .subscribe((count) => setInvoiceErrors(count))

    return () => sub.unsubscribe()
  }, [])

  return { invoiceErrors }
}
