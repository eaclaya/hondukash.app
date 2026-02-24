import { create } from 'zustand'
import { generateDraftNumber, toISODate } from '@/shared/utils'

interface DraftItem {
  productServerId: string
  productName: string
  sku: string | null
  quantity: number
  unitPrice: number
  discountAmount: number
  taxAmount: number
  taxRate: number
  total: number
}

interface InvoiceDraftState {
  // Wizard step (0-3)
  step: number

  // Step 1: Client
  clientId: string | null
  clientName: string | null

  // Step 2: Items
  items: DraftItem[]

  // Step 3: Review
  paymentType: 'cash' | 'credit'
  dueDate: string | null
  notes: string | null

  // Computed
  subtotal: number
  taxAmount: number
  discountAmount: number
  total: number

  // Draft number
  draftNumber: string

  // Actions
  setStep: (step: number) => void
  nextStep: () => void
  prevStep: () => void
  setClient: (clientId: string, clientName: string) => void
  addItem: (item: DraftItem) => void
  updateItem: (index: number, item: Partial<DraftItem>) => void
  removeItem: (index: number) => void
  setPaymentType: (type: 'cash' | 'credit') => void
  setDueDate: (date: string | null) => void
  setNotes: (notes: string | null) => void
  recalculateTotals: () => void
  initDraft: () => void
  reset: () => void
}

function calculateTotals(items: DraftItem[]) {
  const subtotal = items.reduce((sum, item) => sum + (item.quantity * item.unitPrice - item.discountAmount), 0)
  const taxAmount = items.reduce((sum, item) => sum + item.taxAmount, 0)
  const discountAmount = items.reduce((sum, item) => sum + item.discountAmount, 0)
  const total = Math.round((subtotal + taxAmount) * 100) / 100

  return { subtotal: Math.round(subtotal * 100) / 100, taxAmount: Math.round(taxAmount * 100) / 100, discountAmount: Math.round(discountAmount * 100) / 100, total }
}

export const useInvoiceDraftStore = create<InvoiceDraftState>((set, get) => ({
  step: 0,
  clientId: null,
  clientName: null,
  items: [],
  paymentType: 'cash',
  dueDate: null,
  notes: null,
  subtotal: 0,
  taxAmount: 0,
  discountAmount: 0,
  total: 0,
  draftNumber: '',

  setStep: (step) => set({ step }),
  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, 3) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),

  setClient: (clientId, clientName) => set({ clientId, clientName }),

  addItem: (item) => {
    const items = [...get().items, item]
    set({ items, ...calculateTotals(items) })
  },

  updateItem: (index, updates) => {
    const items = [...get().items]
    items[index] = { ...items[index], ...updates }
    set({ items, ...calculateTotals(items) })
  },

  removeItem: (index) => {
    const items = get().items.filter((_, i) => i !== index)
    set({ items, ...calculateTotals(items) })
  },

  setPaymentType: (paymentType) => set({ paymentType }),
  setDueDate: (dueDate) => set({ dueDate }),
  setNotes: (notes) => set({ notes }),

  recalculateTotals: () => {
    const { items } = get()
    set(calculateTotals(items))
  },

  initDraft: () => {
    if (!get().draftNumber) {
      set({ draftNumber: generateDraftNumber() })
    }
  },

  reset: () => set({
    step: 0,
    clientId: null,
    clientName: null,
    items: [],
    paymentType: 'cash',
    dueDate: null,
    notes: null,
    subtotal: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 0,
    draftNumber: generateDraftNumber(),
  }),
}))
