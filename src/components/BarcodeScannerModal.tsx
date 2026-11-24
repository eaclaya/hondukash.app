import { useEffect, useMemo, useRef } from 'react'
import { Modal, View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme, type Colors } from '@/theme'
import { useTranslation } from '@/i18n'
import { CloseIcon } from '@/components/ActionIcons'

interface BarcodeScannerModalProps {
  visible: boolean
  onClose: () => void
  /** Called once with the scanned value; the modal closes itself afterwards. */
  onScanned: (value: string) => void
}

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr'] as const

/** Full-screen camera that reads one barcode and hands it back (used to fill product search). */
export default function BarcodeScannerModal({ visible, onClose, onScanned }: BarcodeScannerModalProps) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [permission, requestPermission] = useCameraPermissions()
  const handled = useRef(false)

  useEffect(() => {
    if (visible) {
      handled.current = false
      if (permission && !permission.granted && permission.canAskAgain) requestPermission()
    }
  }, [visible, permission?.granted])

  const handleScan = ({ data }: { data: string }) => {
    if (handled.current || !data) return
    handled.current = true
    onScanned(data)
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={styles.container}>
        {Platform.OS !== 'web' && permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
            onBarcodeScanned={handleScan}
          />
        ) : (
          <View style={styles.permission}>
            <Text style={styles.permissionTitle}>{t('qrScan.permissionTitle')}</Text>
            <Text style={styles.permissionText}>{t('qrScan.permissionMessage')}</Text>
            <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
              <Text style={styles.permissionButtonText}>{t('qrScan.grantPermission')}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          >
            <CloseIcon color="#fff" />
          </TouchableOpacity>
          <Text style={styles.title}>{t('common.scanBarcode')}</Text>
          <View style={styles.closeButton} />
        </View>

        {permission?.granted && (
          <View pointerEvents="none" style={styles.frameWrap}>
            <View style={styles.frame} />
            <Text style={styles.hint}>{t('common.scanBarcodeHint')}</Text>
          </View>
        )}
      </View>
    </Modal>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    topBar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    closeButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.4)',
    },
    title: {
      color: '#fff',
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
    },
    frameWrap: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
    },
    frame: {
      width: 280,
      height: 160,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: '#fff',
    },
    hint: {
      color: '#fff',
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
    },
    permission: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      backgroundColor: c.bg,
      gap: 12,
    },
    permissionTitle: {
      fontSize: 18,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
    },
    permissionText: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
      textAlign: 'center',
    },
    permissionButton: {
      marginTop: 8,
      backgroundColor: c.primary,
      borderRadius: 18,
      paddingHorizontal: 24,
      paddingVertical: 14,
    },
    permissionButtonText: {
      color: c.primaryText,
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
    },
  })
