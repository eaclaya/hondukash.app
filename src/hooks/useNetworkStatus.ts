import { useEffect, useState } from 'react'
import { create } from 'zustand'
import NetInfo, { NetInfoState } from '@react-native-community/netinfo'

interface NetworkOverrideState {
  override: boolean | null // null = use real status, true/false = forced
  setOverride: (value: boolean | null) => void
}

export const useNetworkOverride = create<NetworkOverrideState>((set) => ({
  override: null,
  setOverride: (value) => set({ override: value }),
}))

export function useNetworkStatus() {
  const [realConnected, setRealConnected] = useState<boolean | null>(null)
  const [connectionType, setConnectionType] = useState<string | null>(null)
  const override = useNetworkOverride((s) => s.override)

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
      setRealConnected(state.isConnected)
      setConnectionType(state.type)
    })

    return () => unsubscribe()
  }, [])

  const isConnected = override !== null ? override : realConnected

  return { isConnected, connectionType }
}
