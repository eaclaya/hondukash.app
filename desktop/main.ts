import { app, BrowserWindow, ipcMain, safeStorage } from 'electron'
import Store from 'electron-store'
import path from 'path'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const store: any = new Store({ name: 'secure-storage' })

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'HonduKash',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:8081')
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// --- Secure storage IPC handlers ---

ipcMain.handle('secure-store:get', (_event, key: string) => {
  const encrypted = store.get(key)
  if (!encrypted) return null
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
  } catch {
    return null
  }
})

ipcMain.handle('secure-store:set', (_event, key: string, value: string) => {
  const encrypted = safeStorage.encryptString(value).toString('base64')
  store.set(key, encrypted)
})

ipcMain.handle('secure-store:delete', (_event, key: string) => {
  store.delete(key)
})

// --- App lifecycle ---

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (mainWindow === null) createWindow()
})
