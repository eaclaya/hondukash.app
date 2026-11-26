/**
 * The dev-only handle a QA run drives this app through, as `globalThis.__hk`: from the browser
 * console on web, or from the Hermes debugger Metro serves (`/json/list`, `Runtime.evaluate`) on a
 * simulator.
 *
 * It holds no behaviour of its own: it hands over the app's own stores, the ones the screens
 * read and write, so a run can compose a cart without tapping every line. Composing a sale
 * stays in the run's own script, and saving stays on the screen's own button, so the save path
 * (register duty, tender guard, the stored rows) is the one a cashier takes.
 *
 * Installed only under `__DEV__`, so a release build has no such surface.
 */
import { database } from '@/db'
import { useInvoiceDraftStore } from '@/stores/invoice-draft'
import { useNetworkOverride } from '@/hooks/useNetworkStatus'
import { useRegisterStore } from '@/stores/register'
import { useSyncStore } from '@/stores/sync'
import { useAuthStore } from '@/stores/auth'
import { useConfigStore } from '@/stores/config'

export type QaBridge = {
  database: typeof database
  draft: typeof useInvoiceDraftStore
  network: typeof useNetworkOverride
  register: typeof useRegisterStore
  sync: typeof useSyncStore
  auth: typeof useAuthStore
  config: typeof useConfigStore
}

declare global {
  // eslint-disable-next-line no-var
  var __hk: QaBridge | undefined
}

export function installQaBridge(): void {
  if (!__DEV__) return
  globalThis.__hk = {
    database,
    draft: useInvoiceDraftStore,
    network: useNetworkOverride,
    register: useRegisterStore,
    sync: useSyncStore,
    auth: useAuthStore,
    config: useConfigStore,
  }
}
