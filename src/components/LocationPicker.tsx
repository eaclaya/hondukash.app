import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native'
import MapView, { Marker, type Region } from 'react-native-maps'
import * as Location from 'expo-location'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
import { showToast } from '@/components/Toast'

interface LocationPickerProps {
  value: { lat: number; lng: number } | null
  onChange?: (coords: { lat: number; lng: number }) => void
  readOnly?: boolean
}

const ZOOM_DELTA = 0.005
const DEFAULT_REGION: Region = {
  latitude: 14.5,
  longitude: -87.2,
  latitudeDelta: 2.5,
  longitudeDelta: 2.5,
}

export default function LocationPicker({ value, onChange, readOnly = false }: LocationPickerProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const mapRef = useRef<MapView>(null)
  const [isPinning, setIsPinning] = useState(false)
  const [userRegion, setUserRegion] = useState<Region | null>(null)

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
        const region: Region = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          latitudeDelta: ZOOM_DELTA,
          longitudeDelta: ZOOM_DELTA,
        }
        setUserRegion(region)
        mapRef.current?.animateToRegion(region, 400)
      } catch {
        // Silent — falls back to DEFAULT_REGION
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

      const region: Region = {
        latitude: coords.lat,
        longitude: coords.lng,
        latitudeDelta: ZOOM_DELTA,
        longitudeDelta: ZOOM_DELTA,
      }
      mapRef.current?.animateToRegion(region, 400)
    } catch {
      Alert.alert(t('common.error'), t('clients.locationError'))
    } finally {
      setIsPinning(false)
    }
  }, [onChange, t])

  const handleMarkerDragEnd = useCallback(
    (e: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) => {
      const { latitude, longitude } = e.nativeEvent.coordinate
      onChange?.({ lat: latitude, lng: longitude })
    },
    [onChange],
  )

  // Read-only with no coords — text fallback (empty map not useful here)
  if (readOnly && !value) {
    return <Text style={styles.noLocationText}>{t('clients.noLocation')}</Text>
  }

  const mapHeight = readOnly ? 180 : 200
  const initialRegion: Region = value
    ? { latitude: value.lat, longitude: value.lng, latitudeDelta: ZOOM_DELTA, longitudeDelta: ZOOM_DELTA }
    : userRegion ?? DEFAULT_REGION
  const buttonLabel = value ? t('clients.repinLocation') : t('clients.pinLocation')

  return (
    <View>
      <View style={[styles.mapContainer, { height: mapHeight }]}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={initialRegion}
          scrollEnabled={!readOnly}
          zoomEnabled={!readOnly}
          rotateEnabled={!readOnly}
          pitchEnabled={!readOnly}
        >
          {value && (
            <Marker
              coordinate={{ latitude: value.lat, longitude: value.lng }}
              draggable={!readOnly}
              onDragEnd={readOnly ? undefined : handleMarkerDragEnd}
            />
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
