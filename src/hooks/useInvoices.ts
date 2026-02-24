import { useState, useEffect } from 'react'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'

/**
 * Hook to observe all invoices sorted by issue date descending.
 */
export function useInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sub = database
      .get<Invoice>('invoices')
      .query(Q.sortBy('issue_date', Q.desc))
      .observe()
      .subscribe((records) => {
        setInvoices(records)
        setIsLoading(false)
      })

    return () => sub.unsubscribe()
  }, [])

  return { invoices, isLoading }
}

/**
 * Hook to observe a single invoice by ID with its items.
 */
export function useInvoice(invoiceId: string | undefined) {
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [items, setItems] = useState<InvoiceItem[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    if (!invoiceId) {
      setIsLoading(false)
      return
    }

    const invoiceSub = database
      .get<Invoice>('invoices')
      .findAndObserve(invoiceId)
      .subscribe({
        next: (record) => {
          setInvoice(record)
          setIsLoading(false)
        },
        error: () => {
          setInvoice(null)
          setIsLoading(false)
        },
      })

    const itemsSub = database
      .get<InvoiceItem>('invoice_items')
      .query(Q.where('invoice_id', invoiceId))
      .observe()
      .subscribe((records) => {
        setItems(records)
      })

    return () => {
      invoiceSub.unsubscribe()
      itemsSub.unsubscribe()
    }
  }, [invoiceId])

  return { invoice, items, isLoading }
}

/**
 * Hook to get count of unsynced invoices.
 */
export function useUnsyncedInvoiceCount() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    const sub = database
      .get<Invoice>('invoices')
      .query(Q.where('is_synced', false))
      .observeCount()
      .subscribe((c) => setCount(c))

    return () => sub.unsubscribe()
  }, [])

  return count
}
