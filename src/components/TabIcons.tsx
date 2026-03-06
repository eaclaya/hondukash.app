import Svg, { Path, Rect, Circle, G } from 'react-native-svg'

interface TabIconProps {
  color: string
  active: boolean
  size?: number
}

export function HomeIcon({ color, active, size = 22 }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        strokeLinejoin="round"
        fill={active ? color : 'none'}
        fillOpacity={0.08}
      />
      <Path
        d="M9 21V12h6v9"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export function ProductsIcon({ color, active, size = 22 }: TabIconProps) {
  const sw = active ? 2 : 1.5
  const fillVal = active ? color : 'none'
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={3} width={8} height={8} rx={2} stroke={color} strokeWidth={sw} fill={fillVal} fillOpacity={0.08} />
      <Rect x={13} y={3} width={8} height={8} rx={2} stroke={color} strokeWidth={sw} fill={fillVal} fillOpacity={0.08} />
      <Rect x={3} y={13} width={8} height={8} rx={2} stroke={color} strokeWidth={sw} />
      <Rect x={13} y={13} width={8} height={8} rx={2} stroke={color} strokeWidth={sw} />
    </Svg>
  )
}

export function InvoicesIcon({ color, active, size = 22 }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        fill={active ? color : 'none'}
        fillOpacity={0.08}
        strokeLinejoin="round"
      />
      <Path
        d="M14 2v6h6M8 13h8M8 17h5"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        strokeLinecap="round"
      />
    </Svg>
  )
}

export function ClientsIcon({ color, active, size = 22 }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={9}
        cy={7}
        r={4}
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        fill={active ? color : 'none'}
        fillOpacity={0.08}
      />
      <Path
        d="M2 21v-1a5 5 0 015-5h4a5 5 0 015 5v1"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M16 3.13a4 4 0 010 7.75M21 21v-1a5 5 0 00-3-4.58"
        stroke={color}
        strokeWidth={active ? 2 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export function SettingsIcon({ color, active, size = 22 }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <G stroke={color} strokeWidth={active ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round">
        <Circle cx={12} cy={12} r={3} fill={active ? color : 'none'} fillOpacity={0.08} />
        <Path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </G>
    </Svg>
  )
}
