/**
 * Multi-keyword search: every token in the query must appear
 * somewhere across the combined searchable fields (AND logic).
 */
export function matchesKeywords(
  query: string,
  ...fields: (string | null | undefined)[]
): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const combined = fields.filter(Boolean).join(' ').toLowerCase()
  return tokens.every((token) => combined.includes(token))
}
