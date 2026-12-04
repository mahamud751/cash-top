import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type { Candle } from './Candles';

const paths = {
  menu: 'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
  bell: 'M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7l1 2H4z M10 21q2 2 4 0',
  home: 'M3 10 12 3l9 7v10h-6v-6H9v6H3z',
  trade:
    'M5 3v3m0 8v5M3 6h4v8H3z M12 5v5m0 7v4m-2-11h4v7h-4z M19 2v3m0 7v6m-2-13h4v7h-4z',
  activity: 'M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8m-8 4h6',
  admin: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5z M9 12l2 2 4-5',
  deposit: 'M12 3v13m-5-5 5 5 5-5 M4 16v5h16v-5',
  withdraw: 'M12 16V3m-5 5 5-5 5 5 M4 16v5h16v-5',
  up: 'M5 17 17 5M7 5h10v10',
  chevron: 'm9 5 7 7-7 7',
  wallet: 'M3 6h17v14H3z M3 6l14-4v4m-3 6h6v4h-6z',
  close: 'M5 5l14 14M19 5 5 19',
  eye: 'M2 12q10-14 20 0-10 14-20 0z M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  globe:
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M4 21c1-4 4-6 8-6s7 2 8 6',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3z M16 13.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
};
export type IconName = keyof typeof paths;
export function Icon({
  name,
  size = 22,
  color = '#10201b',
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Mark() {
  return (
    <Svg width={30} height={30} viewBox="0 0 40 40">
      <Path fill="#10201b" d="M15 4h17l-6 8h-9l-7 8 7 8h15l-6 8H13L1 21z" />
      <Path fill="#1f9d74" d="M21 15h16l-7 9H14z" />
    </Svg>
  );
}
export function Orbit() {
  return (
    <Svg width={172} height={165} viewBox="0 0 172 165">
      <G rotation={-32} origin="90,82">
        {Array.from({ length: 40 }, (_, i) => {
          const a = (i * Math.PI) / 20;
          return (
            <Ellipse
              key={i}
              cx={90 + 39 * Math.cos(a)}
              cy={82 + 18 * Math.sin(a)}
              rx={19 + 3 * Math.sin(a)}
              ry={30}
              rotation={i * 9}
              origin={`${90 + 39 * Math.cos(a)},${82 + 18 * Math.sin(a)}`}
              fill="none"
              stroke={i % 5 === 0 ? '#c9f3dd' : '#6fbf9b'}
              strokeWidth={1.2}
            />
          );
        })}
      </G>
    </Svg>
  );
}
export function Chart({
  values,
  labels,
}: {
  values: number[];
  labels: string[];
}) {
  const low = Math.min(...values, 0),
    high = Math.max(...values, 1);
  const points = values.map((v, i) => [
    3 + (294 * i) / Math.max(1, values.length - 1),
    73 - (64 * (v - low)) / (high - low),
  ]);
  const line = points
      .map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y)
      .join(' '),
    last = points[points.length - 1];
  return (
    <View>
      <Svg
        width="100%"
        height={93}
        viewBox="0 0 300 84"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1f9d74" stopOpacity={0.22} />
            <Stop offset="1" stopColor="#1f9d74" stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        {[14, 43, 73].map(y => (
          <Path
            key={y}
            d={`M0 ${y}h300`}
            stroke="#e6eae8"
            strokeDasharray="3 4"
          />
        ))}
        <Path d={line + ' L297 82 L3 82Z'} fill="url(#shade)" />
        <Path
          d={line}
          fill="none"
          stroke="#0f6b4f"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <Circle cx={last[0]} cy={last[1]} r={3} fill="#0f6b4f" />
      </Svg>
      <View style={styles.labels}>
        {labels.map((l, i) => (
          <Text key={i} style={styles.label}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function CandleChart({
  candles,
  selected,
}: {
  candles: Candle[];
  selected: number | null;
}) {
  const high = Math.max(...candles.map(c => c.high));
  const low = Math.min(...candles.map(c => c.low));
  const y = (price: number) =>
    8 + (164 * (high - price)) / Math.max(high - low, 0.01);
  const slot = 300 / candles.length;
  return (
    <Svg
      width="100%"
      height={200}
      viewBox="0 0 300 180"
      preserveAspectRatio="none"
    >
      {[8, 49, 90, 131, 172].map(line => (
        <Path key={line} d={`M0 ${line}h300`} stroke="#eef1f0" />
      ))}
      {selected !== null && (
        <Rect
          x={selected * slot}
          y={0}
          width={slot}
          height={180}
          fill="#e2f1e9"
        />
      )}
      {candles.map((c, i) => {
        const color = c.close >= c.open ? '#15916a' : '#cf4b45';
        const x = (i + 0.5) * slot;
        return (
          <G key={c.time}>
            <Path
              d={`M${x} ${y(c.high)}V${y(c.low)}`}
              stroke={color}
              strokeWidth={1}
            />
            <Rect
              x={x - slot * 0.32}
              y={y(Math.max(c.open, c.close))}
              width={slot * 0.64}
              height={Math.max(1.2, Math.abs(y(c.open) - y(c.close)))}
              rx={0.8}
              fill={color}
            />
          </G>
        );
      })}
      <Path
        d={`M0 ${y(candles[candles.length - 1].close)}h300`}
        stroke="#10201b"
        strokeOpacity={0.45}
        strokeDasharray="3 3"
        strokeWidth={0.8}
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 11, color: '#66736e' },
});

export function CardGradient({ from, to }: { from: string; to: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="panel" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#panel)" />
      </Svg>
    </View>
  );
}
