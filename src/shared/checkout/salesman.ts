/**
 * Who sells: always a user (`salesman_type: 'user'`, checkout contract B §5). The server does not
 * check the salesman at all, so these rules hold only on the device.
 */
export interface SalesmanConfig {
  enabled: boolean
  salesmen: Array<{ id: string; name: string }>
  default_for_current_user?: { id: string; name: string } | null
}

/**
 * The salesman a sale starts with:
 * - none when the feature is off;
 * - the user themself without `invoices:change_salesman`;
 * - else the client's salesman when it is a selectable seller, else the user when they sell.
 */
export function initialSalesman(
  config: SalesmanConfig | null | undefined,
  canChangeSalesman: boolean,
  clientSalesmanId: string | null,
): string | null {
  if (!config?.enabled) return null
  const self = config.default_for_current_user?.id ?? null
  if (!canChangeSalesman) return self
  if (clientSalesmanId && config.salesmen.some((s) => s.id === clientSalesmanId)) return clientSalesmanId
  return self
}

/** The salesman actually sent: one the user may not pick falls back to the rule above. */
export function allowedSalesman(
  config: SalesmanConfig | null | undefined,
  canChangeSalesman: boolean,
  chosen: string | null,
  clientSalesmanId: string | null,
): string | null {
  if (!config?.enabled) return null
  if (!canChangeSalesman) return config.default_for_current_user?.id ?? null
  if (chosen && config.salesmen.some((s) => s.id === chosen)) return chosen
  return initialSalesman(config, canChangeSalesman, clientSalesmanId)
}
