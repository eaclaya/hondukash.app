/**
 * Stock a sale may take: on hand less what is reserved, summed per product across the cart
 * (checkout contract Part 0 §0.2 row 7, A §6). The push checks only `quantity` per line and
 * unlocked, so overselling has to be stopped here. Services never count.
 */
export function availableStock(row: { quantity: number; reservedQuantity?: number | null } | null | undefined): number {
  if (!row) return 0
  return Math.max(Number(row.quantity ?? 0) - Math.max(Number(row.reservedQuantity ?? 0), 0), 0)
}

/** Whether `wanted` units of a product exceed what the store can sell. */
export function exceedsStock(input: {
  wanted: number
  available: number
  isService: boolean
  takesStock: boolean
}): boolean {
  if (input.isService || !input.takesStock) return false
  return input.wanted > input.available
}
