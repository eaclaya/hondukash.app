import { create } from 'zustand'
import { calculateLineTotal, calculateTaxAmount, calculateSummary } from '@/shared/utils/calculations'

interface DraftItem {
  productId: string
  productName: string
  productThumbUrl: string | null
  sku: string | null
  description: string | null
  quantity: number
  unitPrice: number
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

  // Payment info (cash invoices only)
  paymentMethod: string | null
  paymentAccountId: string | null
  referenceNumber: string | null
  cashTendered: number

  // Computed
  subtotal: number
  taxAmount: number
  discountAmount: number
  total: number

  // Actions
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

function computeTotals(items: DraftItem[]) {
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
  subtotal: 0,
  taxAmount: 0,
  discountAmount: 0,
  total: 0,

  setStep: (step) => set({ step }),
  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, 3) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),

  setClient: (clientId, clientName, priceListId, salesmanId) => set({
    clientId,
    clientName,
    clientPriceListId: priceListId ?? null,
    clientSalesmanId: salesmanId ?? null,
    salesmanId: salesmanId ?? null,
  }),

  addItem: (item) => {
    const items = [...get().items, item]
    set({ items, ...computeTotals(items) })
  },

  updateItem: (index, updates) => {
    const items = [...get().items]
    items[index] = { ...items[index], ...updates }
    set({ items, ...computeTotals(items) })
  },

  removeItem: (index) => {
    const items = get().items.filter((_, i) => i !== index)
    set({ items, ...computeTotals(items) })
  },

  setDocumentType: (documentType) => set({ documentType }),
  setPaymentType: (paymentType) => set({ paymentType }),
  setDueDate: (dueDate) => set({ dueDate }),
  setNotes: (notes) => set({ notes }),
  setSalesmanId: (salesmanId) => set({ salesmanId }),
  setPaymentMethod: (paymentMethod) => set({ paymentMethod }),
  setPaymentAccountId: (paymentAccountId) => set({ paymentAccountId }),
  setReferenceNumber: (referenceNumber) => set({ referenceNumber }),
  setCashTendered: (cashTendered) => set({ cashTendered }),

  setInvoicePriceList: (priceListId, cleared) => set({
    invoicePriceListId: priceListId,
    invoicePriceListCleared: cleared ?? false,
  }),

  setItemPriceList: (index, priceListId) => {
    const items = [...get().items]
    items[index] = { ...items[index], priceListId }
    set({ items })
  },

  recalculateTotals: () => {
    const { items } = get()
    set(computeTotals(items))
  },

  reset: () => set({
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
    subtotal: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 0,
  }),
}))
