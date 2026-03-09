import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  getSecureItem: (key: string): Promise<string | null> =>
    ipcRenderer.invoke('secure-store:get', key),

  setSecureItem: (key: string, value: string): Promise<void> =>
    ipcRenderer.invoke('secure-store:set', key, value),

  deleteSecureItem: (key: string): Promise<void> =>
    ipcRenderer.invoke('secure-store:delete', key),
})
