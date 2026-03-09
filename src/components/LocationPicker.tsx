import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native'
import Mapbox, { MapView, Camera, MarkerView } from '@rnmapbox/maps'
import * as Location from 'expo-location'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
import { showToast } from '@/components/Toast'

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
  const cameraRef = useRef<Camera>(null)
  const [isPinning, setIsPinning] = useState(false)

  // When no saved coords, center map on the device's current location
  useEffect(() => {
    if (value || readOnly) return
    let cancelled = false
    ;(async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync()
        if (status !== 'granted' || cancelled) return
        const pos = await Location.getCurrentPositionAsync({})
        if (cancelled) return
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

  const handlePinLocation = useCallback(async () => {
    setIsPinning(true)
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
      setIsPinning(false)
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
  const buttonLabel = value ? t('clients.repinLocation') : t('clients.pinLocation')

  return (
    <View>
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
            <MarkerView
              coordinate={[value.lng, value.lat]}
              allowOverlap
            >
              <View style={styles.marker}>
                <View style={styles.markerDot} />
              </View>
            </MarkerView>
          )}
        </MapView>
      </View>
      {value && (
        <Text style={styles.coordsText}>
          {value.lat.toFixed(6)}, {value.lng.toFixed(6)}
        </Text>
      )}
      {!readOnly && (
        <TouchableOpacity
          style={value ? styles.repinButton : styles.pinButton}
          onPress={handlePinLocation}
          disabled={isPinning}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={buttonLabel}
        >
          {isPinning ? (
            <ActivityIndicator size="small" color={value ? colors.text : colors.primaryText} />
          ) : (
            <Text style={value ? styles.repinButtonText : styles.pinButtonText}>
              {buttonLabel}
            </Text>
          )}
        </TouchableOpacity>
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
    pinButton: {
      backgroundColor: c.primary,
      borderRadius: 10,
      paddingVertical: 14,
      alignItems: 'center',
    },
    pinButtonText: {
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
    marker: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: 'rgba(0, 0, 0, 0.15)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    markerDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: c.primary,
      borderWidth: 2,
      borderColor: '#fff',
    },
    coordsText: {
      fontSize: 12,
      color: c.textSecondary,
      marginTop: 6,
      textAlign: 'center',
    },
    repinButton: {
      backgroundColor: c.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: 12,
      alignItems: 'center',
      marginTop: 8,
    },
    repinButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: c.text,
    },
  })
