import { create } from 'zustand'
import { calculateSummary } from '@/shared/utils/calculations'
import { cents } from '@/shared/pricing/money'
import { priceTypedLine } from '@/shared/checkout/typedPrice'

/**
 * Prices a cart the way the server's `POST /invoices/preview` does. Set by the invoice screen
 * from the synced catalogue (`usePricingEngine`); the push stores the device's prices as sent,
 * so every figure on a line comes from here rather than from the screen.
 */
export type CartPricer = (cart: PreviewCart) => PreviewResult

export interface PreviewCart {
  client_id: string | null
  /** Present (possibly null) when the seller chose a document list or "Detalle". */
  price_list_id?: string | null
  items: Array<{
    product_id: string
    quantity: number
    discount_amount: number
    manual_discount_type: 'percentage' | 'fixed' | 'none'
    manual_discount_value: number
    price_list_id: string | null
  }>
}

export interface PreviewResult {
  items: Array<{
    unit_price: number
    discount_amount: number
    tax_amount: number
    total: number
    applied_rules: Array<Record<string, unknown>>
    list_price: number | null
    tax_rate_id: string | null
    tax_rate_type: string | null
    tax_rate_value: number | null
    cost_price: number | null
    below_cost: boolean
  }>
  totals: { gross_subtotal: number; subtotal: number; discount: number; tax_amount: number; total: number }
}

/** What a seller sets on a line; everything else on it is priced. */
export interface DraftLineInput {
  productId: string
  productName: string
  productThumbUrl: string | null
  sku: string | null
  description: string | null
  quantity: number
  /** The product's catalogue `base_price`: stored as the line's `base_unit_price`, as the server does. */
  basePrice: number
  manualDiscountType?: 'percentage' | 'fixed' | null
  manualDiscountValue?: number
  priceListId?: string | null
}

export interface DraftItem {
  productId: string
  productName: string
  productThumbUrl: string | null
  sku: string | null
  description: string | null
  quantity: number
  unitPrice: number
  /** The catalogue price before any list, rule or typed price (`products.base_price`); never repriced. */
  baseUnitPrice: number
  costPrice: number
  discountAmount: number
  taxAmount: number
  taxRate: number
  taxRateId: string | null
  taxRateValue: number
  taxRateType: 'percentage' | 'fixed'
  manualDiscountType: 'percentage' | 'fixed' | null
  manualDiscountValue: number
  total: number
  // Pricing layer fields
  priceListId: string | null         // Layer 3: per-item price list override
  sourcePriceListId: string | null   // Which price list ultimately set the price
  hasListPrice: boolean              // Whether any price list modified the price
  appliedRulesJson: string | null    // Serialized applied pricing rules
  belowCost?: boolean
  /** Net unit price the seller typed (invoices:edit_price); rules and lists no longer replace it. */
  typedUnitPrice?: number | null
}

export type DocumentType = 'invoice' | 'quote'

interface InvoiceDraftState {
  // Wizard step (0-3)
  step: number

  // Edit mode
  editingInvoiceId: string | null

  // Document type (invoice or quote)
  documentType: DocumentType

  // Step 1: Client
  clientId: string | null
  clientName: string | null
  clientPriceListId: string | null
  clientSalesmanId: string | null

  // Invoice-level price list (Layer 2)
  invoicePriceListId: string | null
  invoicePriceListCleared: boolean   // "Detalle" behavior: user explicitly cleared

  // Step 2: Items
  items: DraftItem[]

  // Step 3: Review
  paymentType: 'cash' | 'credit'
  dueDate: string | null
  notes: string | null
  salesmanId: string | null

  /** The sale type (`config.invoices.types`); null files it under the system invoice type. */
  invoiceTypeId: string | null
  /** A name typed for the walk-in client; sent as `client_name`, cash only. */
  typedClientName: string | null
  /** The register the cash goes into, when the user picked one among several. */
  cashSessionId: string | null

  // Payment info (cash invoices only)
  paymentMethod: string | null
  paymentAccountId: string | null
  referenceNumber: string | null
  cashTendered: number

  // Computed
  grossSubtotal: number
  subtotal: number
  taxAmount: number
  discountAmount: number
  total: number

  pricer: CartPricer | null

  // Actions
  setPricer: (pricer: CartPricer | null, options?: { taxInclusive: boolean }) => void
  taxInclusive: boolean
  setInvoiceType: (id: string | null) => void
  setTypedClientName: (name: string | null) => void
  setCashSessionId: (id: string | null) => void
  /** Set (net) or clear the price typed on a line. */
  setItemTypedPrice: (index: number, unitPrice: number | null) => void
  /** Re-price every line and the totals with the current pricer. */
  reprice: () => void
  /**
   * What one product would sell at on this draft right now (client, lists, rules), without
   * adding it: the price-with-tax a product list shows. Null until the pricer is set.
   */
  previewLine: (productId: string, quantity?: number) => PreviewResult['items'][number] | null
  /** Add a line, or add its quantity to the line already selling that product. */
  addLine: (line: DraftLineInput) => void
  setStep: (step: number) => void
  nextStep: () => void
  prevStep: () => void
  setClient: (clientId: string, clientName: string, priceListId?: string | null, salesmanId?: string | null) => void
  addItem: (item: DraftItem) => void
  updateItem: (index: number, item: Partial<DraftItem>) => void
  removeItem: (index: number) => void
  setDocumentType: (type: DocumentType) => void
  setPaymentType: (type: 'cash' | 'credit') => void
  setDueDate: (date: string | null) => void
  setNotes: (notes: string | null) => void
  setSalesmanId: (id: string | null) => void
  setPaymentMethod: (method: string | null) => void
  setPaymentAccountId: (id: string | null) => void
  setReferenceNumber: (ref: string | null) => void
  setCashTendered: (amount: number) => void
  setInvoicePriceList: (priceListId: string | null, cleared?: boolean) => void
  setItemPriceList: (index: number, priceListId: string | null) => void
  recalculateTotals: () => void
  reset: () => void
}

/** Totals for lines that were not priced by the engine (no pricer yet, e.g. a loaded edit). */
function computeTotals(items: DraftItem[]) {
  const gross = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  return {
    grossSubtotal: Math.round(gross * 100) / 100,
    ...summarize(items),
  }
}

function summarize(items: DraftItem[]) {
  return calculateSummary(
    items.map((item) => ({
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount: item.discountAmount,
      taxAmount: item.taxAmount,
      total: item.total,
    }))
  )
}

function cartOf(state: InvoiceDraftState): PreviewCart {
  const cart: PreviewCart = {
    client_id: state.clientId,
    items: state.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      // The engine adds this to what it computes; every discount here is recomputed from inputs.
      discount_amount: 0,
      manual_discount_type: item.manualDiscountType ?? 'none',
      manual_discount_value: item.manualDiscountValue ?? 0,
      price_list_id: item.priceListId ?? null,
    })),
  }
  if (state.invoicePriceListCleared) cart.price_list_id = null
  else if (state.invoicePriceListId) cart.price_list_id = state.invoicePriceListId
  return cart
}

function pricedState(state: InvoiceDraftState, items: DraftItem[]): Partial<InvoiceDraftState> {
  const pricer = state.pricer
  if (!pricer || items.length === 0) return { items, ...computeTotals(items) }

  const result = pricer(cartOf({ ...state, items }))
  const priced = items.map((item, index) => {
    const line = result.items[index]
    if (!line) return item
    const rules = Array.isArray(line.applied_rules) ? line.applied_rules : []
    return {
      ...item,
      unitPrice: line.unit_price,
      discountAmount: line.discount_amount,
      taxAmount: line.tax_amount,
      total: line.total,
      taxRateId: line.tax_rate_id ?? item.taxRateId,
      taxRateValue: Number(line.tax_rate_value ?? 0),
      taxRate: Number(line.tax_rate_value ?? 0),
      taxRateType: (line.tax_rate_type === 'fixed_amount' ? 'fixed' : 'percentage') as DraftItem['taxRateType'],
      costPrice: line.cost_price ?? 0,
      belowCost: Boolean(line.below_cost),
      hasListPrice: line.list_price !== null && line.list_price !== undefined,
      appliedRulesJson: rules.length > 0 ? JSON.stringify(rules) : null,
    }
  })
  if (!priced.some((item) => item.typedUnitPrice !== null && item.typedUnitPrice !== undefined)) {
    return {
      items: priced,
      grossSubtotal: result.totals.gross_subtotal,
      subtotal: result.totals.subtotal,
      taxAmount: result.totals.tax_amount,
      discountAmount: result.totals.discount,
      total: result.totals.total,
    }
  }

  // Typed lines keep the seller's price: no rules, no list, only the manual discount and tax.
  const withTyped = priced.map((item) => {
    if (item.typedUnitPrice === null || item.typedUnitPrice === undefined) return item
    const line = priceTypedLine({
      quantity: item.quantity,
      unitPrice: item.typedUnitPrice,
      manualDiscountType: item.manualDiscountType,
      manualDiscountValue: item.manualDiscountValue,
      taxRateType: item.taxRateType === 'fixed' ? 'fixed_amount' : 'percentage',
      taxRateValue: item.taxRateValue,
      taxInclusive: state.taxInclusive,
    })
    const manual = item.manualDiscountType && line.discountAmount > 0
      ? [{
          rule_id: null,
          rule_type: item.manualDiscountType === 'percentage' ? 'manual_percentage' : 'manual_fixed',
          rule_name: String(item.manualDiscountValue),
          value: item.manualDiscountValue,
          discount_amount: line.discountAmount,
        }]
      : []
    return {
      ...item,
      unitPrice: line.unitPrice,
      discountAmount: line.discountAmount,
      taxAmount: line.taxAmount,
      total: line.total,
      hasListPrice: false,
      belowCost: item.costPrice > 0 && (item.quantity * line.unitPrice - line.discountAmount) / Math.max(item.quantity, 1) < item.costPrice - 0.001,
      appliedRulesJson: manual.length > 0 ? JSON.stringify(manual) : null,
    }
  })
  // Document totals as the engine sums them: settled line figures, then cents.
  const sum = (f: (i: DraftItem) => number) => withTyped.reduce((acc, i) => acc + f(i), 0)
  const subtotal = cents(sum((i) => cents(Math.max(i.quantity * i.unitPrice - i.discountAmount, 0))))
  const taxAmount = cents(sum((i) => i.taxAmount))
  return {
    items: withTyped,
    grossSubtotal: cents(sum((i) => cents(i.quantity * i.unitPrice))),
    subtotal,
    taxAmount,
    discountAmount: cents(sum((i) => i.discountAmount)),
    total: cents(subtotal + taxAmount),
  }
}

export const useInvoiceDraftStore = create<InvoiceDraftState>((set, get) => ({
  step: 0,
  editingInvoiceId: null,
  documentType: 'invoice',
  clientId: null,
  clientName: null,
  clientPriceListId: null,
  clientSalesmanId: null,
  invoicePriceListId: null,
  invoicePriceListCleared: false,
  items: [],
  paymentType: 'cash',
  dueDate: null,
  notes: null,
  salesmanId: null,
  paymentMethod: null,
  paymentAccountId: null,
  referenceNumber: null,
  cashTendered: 0,
  grossSubtotal: 0,
  subtotal: 0,
  taxAmount: 0,
  discountAmount: 0,
  total: 0,
  pricer: null,

  taxInclusive: true,
  invoiceTypeId: null,
  typedClientName: null,
  cashSessionId: null,

  setPricer: (pricer, options) => {
    set(options ? { pricer, taxInclusive: options.taxInclusive } : { pricer })
    if (pricer) get().reprice()
  },

  setInvoiceType: (invoiceTypeId) => set({ invoiceTypeId }),
  setCashSessionId: (cashSessionId) => set({ cashSessionId }),
  setTypedClientName: (typedClientName) => set({ typedClientName: typedClientName?.trim() ? typedClientName : null }),

  setItemTypedPrice: (index, unitPrice) => {
    const state = get()
    const items = [...state.items]
    items[index] = { ...items[index], typedUnitPrice: unitPrice }
    set(pricedState(state, items))
  },

  reprice: () => set((s) => pricedState(s, s.items)),

  previewLine: (productId, quantity = 1) => {
    const state = get()
    if (!state.pricer) return null
    const cart = cartOf({
      ...state,
      items: [{ productId, quantity, manualDiscountType: null, manualDiscountValue: 0, priceListId: null } as DraftItem],
    })
    return state.pricer(cart).items[0] ?? null
  },

  addLine: (line) => {
    const state = get()
    const existing = state.items.findIndex((item) => item.productId === line.productId)
    if (existing >= 0) {
      const items = [...state.items]
      items[existing] = { ...items[existing], quantity: items[existing].quantity + line.quantity }
      set(pricedState(state, items))
      return
    }
    const item: DraftItem = {
      productId: line.productId,
      productName: line.productName,
      productThumbUrl: line.productThumbUrl,
      sku: line.sku,
      description: line.description,
      quantity: line.quantity,
      unitPrice: 0,
      baseUnitPrice: line.basePrice,
      costPrice: 0,
      discountAmount: 0,
      taxAmount: 0,
      taxRate: 0,
      taxRateId: null,
      taxRateValue: 0,
      taxRateType: 'percentage',
      manualDiscountType: line.manualDiscountType ?? null,
      manualDiscountValue: line.manualDiscountValue ?? 0,
      total: 0,
      priceListId: line.priceListId ?? null,
      sourcePriceListId: null,
      hasListPrice: false,
      appliedRulesJson: null,
    }
    set(pricedState(state, [...state.items, item]))
  },

  setStep: (step) => set({ step }),
  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, 3) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),

  setClient: (clientId, clientName, priceListId, salesmanId) => {
    set({
      clientId,
      clientName,
      clientPriceListId: priceListId ?? null,
      clientSalesmanId: salesmanId ?? null,
      salesmanId: salesmanId ?? null,
      typedClientName: null,
    })
    get().reprice()
  },

  addItem: (item) => {
    const state = get()
    set(pricedState(state, [...state.items, item]))
  },

  updateItem: (index, updates) => {
    const state = get()
    const items = [...state.items]
    items[index] = { ...items[index], ...updates }
    set(pricedState(state, items))
  },

  removeItem: (index) => {
    const state = get()
    set(pricedState(state, state.items.filter((_, i) => i !== index)))
  },

  setDocumentType: (documentType) => set({ documentType }),
  // A cash sale has no due date; a stale one would reach the push as credit days.
  setPaymentType: (paymentType) => set(paymentType === 'cash' ? { paymentType, dueDate: null } : { paymentType }),
  setDueDate: (dueDate) => set({ dueDate }),
  setNotes: (notes) => set({ notes }),
  setSalesmanId: (salesmanId) => set({ salesmanId }),
  setPaymentMethod: (paymentMethod) => set({ paymentMethod }),
  setPaymentAccountId: (paymentAccountId) => set({ paymentAccountId }),
  setReferenceNumber: (referenceNumber) => set({ referenceNumber }),
  setCashTendered: (cashTendered) => set({ cashTendered }),

  setInvoicePriceList: (priceListId, cleared) => {
    set({
      invoicePriceListId: priceListId,
      invoicePriceListCleared: cleared ?? false,
    })
    get().reprice()
  },

  setItemPriceList: (index, priceListId) => {
    const state = get()
    const items = [...state.items]
    items[index] = { ...items[index], priceListId }
    set(pricedState(state, items))
  },

  recalculateTotals: () => get().reprice(),

  reset: () => set({
    invoiceTypeId: null,
    cashSessionId: null,
    typedClientName: null,
    step: 0,
    editingInvoiceId: null,
    documentType: 'invoice',
    clientId: null,
    clientName: null,
    clientPriceListId: null,
    clientSalesmanId: null,
    invoicePriceListId: null,
    invoicePriceListCleared: false,
    items: [],
    paymentType: 'cash',
    dueDate: null,
    notes: null,
    salesmanId: null,
    paymentMethod: null,
    paymentAccountId: null,
    referenceNumber: null,
    cashTendered: 0,
    grossSubtotal: 0,
    subtotal: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 0,
  }),
}))
