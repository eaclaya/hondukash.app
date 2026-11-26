import { create } from 'zustand'
import { getRegisterStatus, type RegisterStatus } from '@/api/register'
import { useAuthStore } from './auth'

interface RegisterState {
  /** Last status read from the server; kept when offline so the rules still apply. */
  status: RegisterStatus | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<RegisterStatus | null>
  setStatus: (status: RegisterStatus | null) => void
}

export const useRegisterStore = create<RegisterState>((set, get) => ({
  status: null,
  isLoading: false,
  error: null,

  refresh: async () => {
    const storeId = useAuthStore.getState().store?.id
    if (!storeId) return get().status
    set({ isLoading: true, error: null })
    try {
      const status = await getRegisterStatus(storeId)
      set({ status, isLoading: false })
      return status
    } catch (e: any) {
      set({ isLoading: false, error: e?.message ?? 'register status failed' })
      return get().status
    }
  },

  setStatus: (status) => set({ status }),
}))
