/* eslint-disable no-bitwise */
// A simulated price series. It depends only on the clock and the admin trade
// rate, so every user sees the same candles. It uses no market data and does
// not decide demo trades; it only leans the way the admin rate points.
export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};
export const minute = 60000;
export const timeframes = [
  { label: '15m', step: 15 * minute },
  { label: '1H', step: 60 * minute },
  { label: '1D', step: 1440 * minute },
] as const;

const waves = [
  [11520, 9],
  [1440, 3],
  [240, 1.4],
  [60, 0.7],
  [15, 0.4],
  [4, 0.2],
  [1, 0.08],
  [0.25, 0.04],
] as const;

function noise(n: number, seed: number) {
  let x = Math.imul(n, 374761393) + Math.imul(seed, 668265263);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1;
}

export function simulatedPrice(time: number) {
  return waves.reduce((price, [period, size], seed) => {
    const at = time / (period * minute);
    const n = Math.floor(at);
    const f = at - n;
    const a = noise(n, seed + 1);
    const b = noise(n + 1, seed + 1);
    return price + size * (a + (b - a) * f * f * (3 - 2 * f));
  }, 100);
}

/**
 * How far the visible window climbs (positive rate) or falls (negative rate),
 * in index points. The rate is in hundredths of a percent, as the server sends.
 */
export function trendSize(rate: number) {
  if (!rate) return 0;
  return (
    Math.sign(rate) * Math.min(30, Math.max(10, (Math.abs(rate) / 100) * 2))
  );
}

export function simulatedCandles(
  now: number,
  step: number,
  count = 32,
  rate = 0,
): Candle[] {
  const last = Math.floor(now / step) * step;
  const span = count * step;
  const trend = trendSize(rate);
  // The trend ends at the current price, so earlier prices sit lower when the
  // rate is positive and higher when it is negative.
  const price = (time: number) =>
    simulatedPrice(time) + (trend * (time - now)) / span;
  return Array.from({ length: count }, (_, i) => {
    const time = last - (count - 1 - i) * step;
    const end = Math.min(time + step, now);
    const prices = Array.from({ length: 25 }, (_unused, j) =>
      price(time + ((end - time) * j) / 24),
    );
    return {
      time,
      open: prices[0],
      high: Math.max(...prices),
      low: Math.min(...prices),
      close: prices[24],
    };
  });
}
