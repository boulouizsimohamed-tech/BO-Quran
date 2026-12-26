import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Rect } from 'react-native-svg';
import { useSettings } from '../context/SettingsContext';
import { fontFamily, useTheme } from '../theme';
import { formatNumber } from '../utils/format';
import { ThemedText } from './ThemedText';

/* -------------------------------------------------------------------------- */
/*  Ornament divider — thin lines + an eight-point star                       */
/* -------------------------------------------------------------------------- */

export interface OrnamentDividerProps {
  color?: string;
  width?: number;
  style?: StyleProp<ViewStyle>;
}

export function OrnamentDivider({ color, width = 220, style }: OrnamentDividerProps) {
  const { colors } = useTheme();
  const stroke = color ?? colors.gold;
  const height = Math.round((width / 220) * 22);

  return (
    <View style={[{ width, height, alignItems: 'center', justifyContent: 'center' }, style]} pointerEvents="none">
      <Svg width={width} height={height} viewBox="0 0 220 22" fill="none">
        <Line x1={10} y1={11} x2={91} y2={11} stroke={stroke} strokeWidth={1} opacity={0.5} strokeLinecap="round" />
        <Line x1={129} y1={11} x2={210} y2={11} stroke={stroke} strokeWidth={1} opacity={0.5} strokeLinecap="round" />
        <Circle cx={97} cy={11} r={1.6} fill={stroke} opacity={0.75} />
        <Circle cx={123} cy={11} r={1.6} fill={stroke} opacity={0.75} />
        <Circle cx={14} cy={11} r={1.3} fill={stroke} opacity={0.6} />
        <Circle cx={206} cy={11} r={1.3} fill={stroke} opacity={0.6} />
        <G translate="110, 11">
          <Rect x={-5.4} y={-5.4} width={10.8} height={10.8} rx={1.6} stroke={stroke} strokeWidth={1.3} />
          <Rect
            x={-5.4}
            y={-5.4}
            width={10.8}
            height={10.8}
            rx={1.6}
            stroke={stroke}
            strokeWidth={1.3}
            rotation={45}
            origin="0, 0"
          />
          <Circle cx={0} cy={0} r={1.7} fill={stroke} />
        </G>
      </Svg>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  App mark — overlapping squares forming an eight-point star                */
/* -------------------------------------------------------------------------- */

export interface StarMarkProps {
  size?: number;
  color?: string;
  secondary?: string;
  filledCenter?: boolean;
}

export function StarMark({ size = 28, color, secondary, filledCenter = true }: StarMarkProps) {
  const { colors } = useTheme();
  const primary = color ?? colors.accent;
  const accent = secondary ?? colors.gold;

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Rect
        x={9.2}
        y={9.2}
        width={13.6}
        height={13.6}
        rx={3}
        stroke={accent}
        strokeWidth={1.5}
        rotation={45}
        origin="16, 16"
      />
      <Rect x={8} y={8} width={16} height={16} rx={4.2} stroke={primary} strokeWidth={1.7} />
      {filledCenter ? <Circle cx={16} cy={16} r={2.5} fill={primary} /> : null}
    </Svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Surah number badge (geometric medallion)                                  */
/* -------------------------------------------------------------------------- */

export interface SurahBadgeProps {
  number: number;
  size?: number;
  active?: boolean;
}

export function SurahBadge({ number, size = 48, active = false }: SurahBadgeProps) {
  const { colors } = useTheme();
  const { numeralStyle } = useSettings();
  const fill = active ? colors.accent : colors.accentSoft;
  const stroke = active ? colors.accent : colors.gold;
  const textColor = active ? 'onAccent' : 'accent';

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      pointerEvents="none"
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        style={{ position: 'absolute' }}
      >
        <Rect
          x={10.5}
          y={10.5}
          width={27}
          height={27}
          rx={6}
          rotation={45}
          origin="24, 24"
          fill={fill}
          stroke={stroke}
          strokeWidth={1.4}
        />
        <Rect
          x={8}
          y={8}
          width={32}
          height={32}
          rx={8.5}
          stroke={stroke}
          strokeWidth={1.1}
          opacity={0.45}
        />
      </Svg>
      <ThemedText
        color={textColor}
        style={{
          fontFamily: fontFamily.bold,
          fontSize: size * 0.3,
          lineHeight: size * 0.42,
          textAlign: 'center',
          includeFontPadding: false,
          marginTop: -1,
        }}
      >
        {formatNumber(number, numeralStyle)}
      </ThemedText>
    </View>
  );
}
