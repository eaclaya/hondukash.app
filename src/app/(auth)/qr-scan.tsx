import { useState, useCallback } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRouter } from 'expo-router'
import { useAuth } from '@/hooks/useAuth'
import { useTranslation } from '@/i18n'
import { parseQRLoginUrl } from '@/shared/schemas'

export default function QRScanScreen() {
  const [scanned, setScanned] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const { loginWithQR, loginError, setLoginError } = useAuth()
  const router = useRouter()
  const { t } = useTranslation()

  const handleBarCodeScanned = useCallback(
    async ({ data }: { data: string }) => {
      if (scanned) return
      setScanned(true)
      setProcessing(true)
      setError(null)

      try {
        const qrData = parseQRLoginUrl(data)

        if (!qrData) {
          const detail = __DEV__ ? `\n\nScanned: ${data}` : ''
          setError(t('qrScan.invalidQR') + detail)
          setProcessing(false)
          return
        }

        const success = await loginWithQR(qrData)

        if (!success) {
          // loginWithQR sets loginError with details, use it via useAuth
        }
        // On success, the auth state change triggers redirect in _layout.tsx
      } catch (e: any) {
        const detail = __DEV__ ? `\n\n${e.message}` : ''
        setError(t('qrScan.invalidQR') + detail)
      } finally {
        setProcessing(false)
      }
    },
    [scanned, loginWithQR, t]
  )

  const handleRetry = () => {
    setScanned(false)
    setError(null)
    setLoginError(null)
  }

  const handleManualLogin = () => {
    router.push('/(auth)/tenant-select')
  }

  const handleDevSimulate = () => {
    handleBarCodeScanned({
      data: 'https://demo.hondukash.test/qr/login/dev-test-token-1234567890',
    })
  }

  // Permission not yet determined
  if (!permission) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#1e40af" />
      </View>
    )
  }

  // Permission denied
  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.logo}>HonduKash</Text>
            <Text style={styles.subtitle}>{t('auth.mobileSales')}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.permissionTitle}>{t('qrScan.permissionTitle')}</Text>
            <Text style={styles.permissionMessage}>{t('qrScan.permissionMessage')}</Text>

            <TouchableOpacity
              style={styles.button}
              onPress={requestPermission}
              activeOpacity={0.8}
            >
              <Text style={styles.buttonText}>{t('qrScan.grantPermission')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkButton}
              onPress={handleManualLogin}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>{t('qrScan.manualLogin')}</Text>
            </TouchableOpacity>

            {__DEV__ && (
              <TouchableOpacity
                style={[styles.button, styles.devButton]}
                onPress={handleDevSimulate}
                activeOpacity={0.8}
              >
                <Text style={styles.buttonText}>DEV: Simulate QR Scan</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    )
  }

  // Processing state
  if (processing) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.logo}>HonduKash</Text>
            <Text style={styles.subtitle}>{t('auth.mobileSales')}</Text>
          </View>
          <View style={styles.card}>
            <ActivityIndicator size="large" color="#1e40af" />
            <Text style={styles.processingText}>{t('qrScan.processing')}</Text>
          </View>
        </View>
      </View>
    )
  }

  // Error state
  const displayError = error || loginError
  if (displayError) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.logo}>HonduKash</Text>
            <Text style={styles.subtitle}>{t('auth.mobileSales')}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.errorText}>{displayError}</Text>

            <TouchableOpacity
              style={styles.button}
              onPress={handleRetry}
              activeOpacity={0.8}
            >
              <Text style={styles.buttonText}>{t('qrScan.tryAgain')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkButton}
              onPress={handleManualLogin}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>{t('qrScan.manualLogin')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    )
  }

  // Camera active
  return (
    <View style={styles.cameraContainer}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      {/* Overlay */}
      <View style={styles.overlay}>
        <View style={styles.overlayHeader}>
          <Text style={styles.overlayLogo}>HonduKash</Text>
          <Text style={styles.overlaySubtitle}>{t('qrScan.instruction')}</Text>
        </View>

        {/* Viewfinder frame */}
        <View style={styles.viewfinderRow}>
          <View style={styles.overlayFill} />
          <View style={styles.viewfinder}>
            {/* Corner accents */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
          <View style={styles.overlayFill} />
        </View>

        <View style={styles.overlayFooter}>
          <TouchableOpacity
            style={styles.manualLoginButton}
            onPress={handleManualLogin}
            activeOpacity={0.7}
          >
            <Text style={styles.manualLoginText}>{t('qrScan.manualLogin')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  )
}

const VIEWFINDER_SIZE = 260
const CORNER_SIZE = 32
const CORNER_WIDTH = 4

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logo: {
    fontSize: 36,
    fontWeight: '700',
    color: '#1e40af',
  },
  subtitle: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  permissionMessage: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  button: {
    backgroundColor: '#1e40af',
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 32,
    alignItems: 'center',
    width: '100%',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  devButton: {
    backgroundColor: '#f59e0b',
    marginTop: 12,
  },
  linkButton: {
    marginTop: 16,
    paddingVertical: 8,
  },
  linkText: {
    color: '#1e40af',
    fontSize: 14,
    fontWeight: '500',
  },
  processingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#64748b',
  },
  errorText: {
    fontSize: 14,
    color: '#ef4444',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },

  // Camera & overlay
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  overlayHeader: {
    alignItems: 'center',
    paddingTop: 80,
    paddingHorizontal: 24,
  },
  overlayLogo: {
    fontSize: 28,
    fontWeight: '700',
    color: '#ffffff',
  },
  overlaySubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 8,
    textAlign: 'center',
  },
  viewfinderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayFill: {
    flex: 1,
  },
  viewfinder: {
    width: VIEWFINDER_SIZE,
    height: VIEWFINDER_SIZE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
  },
  cornerTL: {
    top: -1,
    left: -1,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderColor: '#ffffff',
    borderTopLeftRadius: 16,
  },
  cornerTR: {
    top: -1,
    right: -1,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderColor: '#ffffff',
    borderTopRightRadius: 16,
  },
  cornerBL: {
    bottom: -1,
    left: -1,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderColor: '#ffffff',
    borderBottomLeftRadius: 16,
  },
  cornerBR: {
    bottom: -1,
    right: -1,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderColor: '#ffffff',
    borderBottomRightRadius: 16,
  },
  overlayFooter: {
    alignItems: 'center',
    paddingBottom: 60,
  },
  manualLoginButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  manualLoginText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '500',
  },
})
