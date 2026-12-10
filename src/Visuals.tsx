import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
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
  trend: 'M3 16l6-6 5 4 7-8m-6 0h6v6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  key: 'M14 3a6 6 0 1 1-4 10l-6 7H2v-4l7-7a6 6 0 0 1 5-6z M15 7h.1',
  mail: 'M2 5h20v14H2z M3 6l9 7 9-7',
  phone: 'M6 2h12v20H6z M11 18h2',
  gift: 'M3 8h18v5H3z M5 13v8h14v-8 M12 8v13 M12 8C2 9 6-3 12 8c6-11 10 1 0 0z',
  enter: 'M3 12h13m-5-5 5 5-5 5 M17 3h4v18h-4',
  addUser:
    'M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M2 21c0-8 11-9 15-4 M19 9v6m-3-3h6',
  spark:
    'm9 2 2 6 6 2-6 2-2 6-2-6-6-2 6-2z M18 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z',
  menu: 'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
  message: 'M3 4h18v13H9l-6 4V4z M7 9h10m-10 4h7',
  headset:
    'M4 15v-3a8 8 0 0 1 16 0v3 M4 13h3.5v6H4z M16.5 13H20v6h-3.5z M18 19c0 1.7-1.5 2.5-4 2.5h-1.5',
  send: 'M4 12 20 4l-4 16-4-6-8-2z M12 14l8-10',
  attach:
    'M20 11.5 12.4 19a5 5 0 0 1-7.1-7.1l7.8-7.8a3.3 3.3 0 0 1 4.7 4.7l-7.8 7.8a1.7 1.7 0 0 1-2.4-2.4l7.1-7.1',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0z M12 7v5l3.5 2',
  smile:
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0z M8 14q4 4 8 0 M9 9.5h.01 M15 9.5h.01',
  file: 'M14 3H6v18h12V7z M14 3v4h4 M9 13h6 M9 17h4',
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
  back: 'm15 5-7 7 7 7',
  wallet: 'M3 6h17v14H3z M3 6l14-4v4m-3 6h6v4h-6z',
  close: 'M5 5l14 14M19 5 5 19',
  book: 'M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2z M22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z',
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
export function ProviderIcon({ provider }: { provider: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {provider === 'Google' ? (
        <>
          <Path
            fill="#4285F4"
            d="M21.6 12.2q0-1-.2-2H12v3.9h5.4a4.7 4.7 0 0 1-2 3.1l3.2 2.4c1.9-1.8 3-4.3 3-7.4z"
          />
          <Path
            fill="#34A853"
            d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.4c-.9.6-2 .9-3.4.9a6 6 0 0 1-5.6-4.2l-3.3 2.5A10 10 0 0 0 12 22z"
          />
          <Path
            fill="#FBBC05"
            d="M6.4 13.9a6 6 0 0 1 0-3.8L3.1 7.6a10 10 0 0 0 0 8.8z"
          />
          <Path
            fill="#EA4335"
            d="M12 5.9c1.5 0 2.7.5 3.7 1.4l2.8-2.8A9.5 9.5 0 0 0 12 2a10 10 0 0 0-8.9 5.6l3.3 2.5A6 6 0 0 1 12 5.9z"
          />
        </>
      ) : provider === 'Facebook' ? (
        <>
          <Circle cx={12} cy={12} r={11} fill="#1877f2" />
          <Path
            fill="white"
            d="M13.7 23v-8h2.7l.5-3.2h-3.2V9.7c0-1 .3-1.6 1.7-1.6h1.6V5.3l-2.3-.2c-2.5 0-4.2 1.5-4.2 4.3v2.4H8V15h2.5v8z"
          />
        </>
      ) : (
        <>
          <Defs>
            <LinearGradient id="insta" x2="0%" y2="100%">
              <Stop offset="0" stopColor="#aa328c" />
              <Stop offset="1" stopColor="#e77b3b" />
            </LinearGradient>
          </Defs>
          <Rect
            x={3}
            y={3}
            width={18}
            height={18}
            rx={5}
            stroke="url(#insta)"
            strokeWidth={2.2}
            fill="none"
          />
          <Circle
            cx={12}
            cy={12}
            r={4.2}
            stroke="#c63f78"
            strokeWidth={2}
            fill="none"
          />
          <Circle cx={17.3} cy={6.8} r={1.2} fill="#aa328c" />
        </>
      )}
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
  const last = candles[candles.length - 1];
  const rising = last.close >= last.open;
  return (
    <View>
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
      <LivePulse
        left={`${((candles.length - 0.5) / candles.length) * 100}%`}
        top={(y(last.close) * 200) / 180}
        color={rising ? '#15916a' : '#cf4b45'}
      />
    </View>
  );
}

// A dot on the latest price with a ring that keeps expanding and fading.
function LivePulse({
  left,
  top,
  color,
}: {
  left: `${number}%`;
  top: number;
  color: string;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View pointerEvents="none" style={[pulseStyles.anchor, { left, top }]}>
      <Animated.View
        style={[
          pulseStyles.ring,
          {
            backgroundColor: color,
            opacity: pulse.interpolate({
              inputRange: [0, 1],
              outputRange: [0.45, 0],
            }),
            transform: [
              {
                scale: pulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.6, 2.6],
                }),
              },
            ],
          },
        ]}
      />
      <View style={[pulseStyles.dot, { backgroundColor: color }]} />
    </View>
  );
}

const pulseStyles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { position: 'absolute', width: 14, height: 14, borderRadius: 7 },
  dot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
});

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

const AnimatedPath = Animated.createAnimatedComponent(Path);
const WAVE =
  'M4 20 C22 18 34 18 42 16 C50 13 56 16 62 26 C68 38 70 46 76 45 ' +
  'C82 44 84 19 90 17 C96 15 99 27 105 29 C110 31 114 30 118 29';
const WAVE_LENGTH = 200;

// A gold market-style line that draws itself in a loop on the income card.
export function IncomeWave({ color = '#f2c230' }: { color?: string }) {
  const draw = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(draw, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.delay(1400),
        Animated.timing(draw, {
          toValue: 2,
          duration: 700,
          easing: Easing.in(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [draw]);
  return (
    <View pointerEvents="none" style={waveStyles.box}>
      <Svg width="100%" height="100%" viewBox="0 0 122 50">
        <Path
          d={WAVE}
          stroke={color}
          strokeOpacity={0.15}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
        />
        <AnimatedPath
          d={WAVE}
          stroke={color}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={[WAVE_LENGTH, WAVE_LENGTH]}
          strokeDashoffset={draw.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [WAVE_LENGTH, 0, -WAVE_LENGTH],
          })}
        />
      </Svg>
    </View>
  );
}

const waveStyles = StyleSheet.create({
  box: { width: 110, height: 46, alignSelf: 'center' },
});
