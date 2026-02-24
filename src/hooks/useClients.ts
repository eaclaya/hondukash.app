import { useState, useEffect } from 'react'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import type Client from '@/db/models/Client'

/**
 * Hook to observe all clients from WatermelonDB.
 */
export function useClients() {
  const [clients, setClients] = useState<Client[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sub = database
      .get<Client>('clients')
      .query()
      .observe()
      .subscribe((records) => {
        setClients(records)
        setIsLoading(false)
      })

    return () => sub.unsubscribe()
  }, [])

  return { clients, isLoading }
}

/**
 * Hook to observe a single client by ID.
 */
export function useClient(clientId: string | undefined) {
  const [client, setClient] = useState<Client | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    if (!clientId) {
      setIsLoading(false)
      return
    }

    const sub = database
      .get<Client>('clients')
      .findAndObserve(clientId)
      .subscribe({
        next: (record) => {
          setClient(record)
          setIsLoading(false)
        },
        error: () => {
          setClient(null)
          setIsLoading(false)
        },
      })

    return () => sub.unsubscribe()
  }, [clientId])

  return { client, isLoading }
}

/**
 * Hook to search clients by name, phone, email, or tax ID.
 */
export function useClientSearch(query: string) {
  const [results, setResults] = useState<Client[]>([])
  const [isSearching, setIsSearching] = useState(false)

  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      setIsSearching(false)
      return
    }

    setIsSearching(true)
    const lowerQuery = query.toLowerCase()

    const sub = database
      .get<Client>('clients')
      .query(
        Q.or(
          Q.where('name', Q.like(`%${Q.sanitizeLikeString(lowerQuery)}%`)),
          Q.where('phone', Q.like(`%${Q.sanitizeLikeString(lowerQuery)}%`)),
          Q.where('email', Q.like(`%${Q.sanitizeLikeString(lowerQuery)}%`)),
          Q.where('tax_id', Q.like(`%${Q.sanitizeLikeString(lowerQuery)}%`))
        )
      )
      .observe()
      .subscribe((records) => {
        setResults(records)
        setIsSearching(false)
      })

    return () => sub.unsubscribe()
  }, [query])

  return { results, isSearching }
}
