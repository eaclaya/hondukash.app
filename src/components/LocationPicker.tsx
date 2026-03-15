import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native'
import Mapbox, { MapView, Camera, PointAnnotation } from '@rnmapbox/maps'
import Svg, { Path } from 'react-native-svg'
import * as Location from 'expo-location'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
import { showToast } from '@/components/Toast'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

// Mapbox public token — safe to embed in client apps
Mapbox.setAccessToken(process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? '')

interface LocationPickerProps {
  value: { lat: number; lng: number } | null
  onChange?: (coords: { lat: number; lng: number }) => void
  readOnly?: boolean
  onScrollEnabled?: (enabled: boolean) => void
}

const DEFAULT_CENTER: [number, number] = [-87.2, 14.5] // [lng, lat] Honduras
const DEFAULT_ZOOM = 6
const PIN_ZOOM = 15

export default function LocationPicker({ value, onChange, readOnly = false, onScrollEnabled }: LocationPickerProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { isConnected } = useNetworkStatus()
  const cameraRef = useRef<Camera>(null)
  const [isLocating, setIsLocating] = useState(false)
  const [isSavingPin, setIsSavingPin] = useState(false)

  // When no saved coords, pin the device's current location by default
  useEffect(() => {
    if (value || readOnly) return
    let cancelled = false
    ;(async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync()
        if (status !== 'granted' || cancelled) return
        const pos = await Location.getCurrentPositionAsync({})
        if (cancelled) return
        onChange?.({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        cameraRef.current?.setCamera({
          centerCoordinate: [pos.coords.longitude, pos.coords.latitude],
          zoomLevel: PIN_ZOOM,
          animationDuration: 400,
        })
      } catch {
        // Silent — falls back to DEFAULT_CENTER
      }
    })()
    return () => { cancelled = true }
  }, [value, readOnly])

  const handleRecenter = useCallback(async () => {
    setIsLocating(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert(t('common.error'), t('clients.locationPermissionDenied'))
        return
      }
      const pos = await Location.getCurrentPositionAsync({})
      cameraRef.current?.setCamera({
        centerCoordinate: [pos.coords.longitude, pos.coords.latitude],
        zoomLevel: PIN_ZOOM,
        animationDuration: 400,
      })
    } catch {
      Alert.alert(t('common.error'), t('clients.locationError'))
    } finally {
      setIsLocating(false)
    }
  }, [t])

  const handleSavePin = useCallback(async () => {
    setIsSavingPin(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert(t('common.error'), t('clients.locationPermissionDenied'))
        return
      }
      const pos = await Location.getCurrentPositionAsync({})
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      onChange?.(coords)
      showToast(t('clients.locationSaved'), 'success')

      cameraRef.current?.setCamera({
        centerCoordinate: [coords.lng, coords.lat],
        zoomLevel: PIN_ZOOM,
        animationDuration: 400,
      })
    } catch {
      Alert.alert(t('common.error'), t('clients.locationError'))
    } finally {
      setIsSavingPin(false)
    }
  }, [onChange, t])

  const handleMapPress = useCallback(
    (feature: GeoJSON.Feature) => {
      if (readOnly || !onChange) return
      if (feature.geometry.type !== 'Point') return
      const [longitude, latitude] = feature.geometry.coordinates
      onChange({ lat: latitude, lng: longitude })
    },
    [readOnly, onChange],
  )

  // Read-only with no coords — text fallback
  if (readOnly && !value) {
    return <Text style={styles.noLocationText}>{t('clients.noLocation')}</Text>
  }

  const mapHeight = readOnly ? 220 : 260
  const centerCoordinate: [number, number] = value
    ? [value.lng, value.lat]
    : DEFAULT_CENTER
  const zoomLevel = value ? PIN_ZOOM : DEFAULT_ZOOM

  return (
    <View>
      {isConnected ? (
        <View
          style={[styles.mapContainer, { height: mapHeight }]}
          onTouchStart={() => !readOnly && onScrollEnabled?.(false)}
          onTouchEnd={() => !readOnly && onScrollEnabled?.(true)}
          onTouchCancel={() => !readOnly && onScrollEnabled?.(true)}
        >
          <MapView
            style={styles.map}
            styleURL="mapbox://styles/mapbox/streets-v12"
            scrollEnabled={!readOnly}
            zoomEnabled={!readOnly}
            rotateEnabled={!readOnly}
            pitchEnabled={!readOnly}
            attributionEnabled={false}
            logoEnabled={false}
            scaleBarEnabled={false}
            onPress={readOnly ? undefined : handleMapPress}
          >
            <Camera
              ref={cameraRef}
              defaultSettings={{
                centerCoordinate,
                zoomLevel,
              }}
            />
            {value && (
              <PointAnnotation
                id="pin"
                coordinate={[value.lng, value.lat]}
                anchor={{ x: 0.5, y: 1 }}
              >
                <Svg width={32} height={40} viewBox="0 0 24 30">
                  <Path
                    d="M12 0C5.373 0 0 5.373 0 12c0 9 12 18 12 18s12-9 12-18c0-6.627-5.373-12-12-12zm0 16a4 4 0 110-8 4 4 0 010 8z"
                    fill="#E53935"
                  />
                </Svg>
              </PointAnnotation>
            )}
          </MapView>
        </View>
      ) : (
        <View style={[styles.mapContainer, styles.offlineMap, { height: mapHeight }]}>
          <Text style={styles.offlineText}>{t('common.offline')}</Text>
        </View>
      )}
      {value && (
        <Text style={styles.coordsText}>
          {value.lat.toFixed(6)}, {value.lng.toFixed(6)}
        </Text>
      )}
      {!readOnly && (
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={styles.recenterButton}
            onPress={handleRecenter}
            disabled={isLocating}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('clients.recenterMap')}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={colors.text} />
            ) : (
              <Text style={styles.recenterButtonText}>
                {t('clients.recenterMap')}
              </Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.savePinButton}
            onPress={handleSavePin}
            disabled={isSavingPin}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('clients.savePin')}
          >
            {isSavingPin ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : (
              <Text style={styles.savePinButtonText}>
                {t('clients.savePin')}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    noLocationText: {
      fontSize: 14,
      color: c.textMuted,
      fontStyle: 'italic',
      paddingVertical: 4,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 8,
    },
    recenterButton: {
      flex: 1,
      backgroundColor: c.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: 12,
      alignItems: 'center',
    },
    recenterButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: c.text,
    },
    savePinButton: {
      flex: 1,
      backgroundColor: c.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    savePinButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: c.primaryText,
    },
    mapContainer: {
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: c.border,
    },
    map: {
      flex: 1,
    },
    offlineMap: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.inputBg ?? c.card,
    },
    offlineText: {
      fontSize: 14,
      color: c.textMuted,
      fontStyle: 'italic',
    },
    coordsText: {
      fontSize: 12,
      color: c.textSecondary,
      marginTop: 6,
      textAlign: 'center',
    },
  })
