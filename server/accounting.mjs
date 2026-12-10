export const currencies = ['BDT', 'USDT', 'INR'];
export const actions = ['deposit', 'withdraw', 'trade'];
// How many deposit amount buttons each currency can have.
export const maxPresets = 8;
export const defaultSettings = {
  name: 'Cash',
  currency: 'USDT',
  features: { deposit: true, withdraw: true, trade: true },
  instructions: { deposit: '', withdraw: '' },
  traderVisible: true,
  // The "Win rate · trades" line on the trader card.
  traderStatsVisible: true,
  // Numbers for that line set by the admin; null shows the user's own trades.
  traderStats: { winRate: null, trades: null },
  // Title of the trading desk chart; '' keeps the app's own title.
  chartTitle: '',
  presets: {
    BDT: [50000, 100000, 200000, 300000],
    USDT: [5000000, 10000000, 20000000, 50000000],
    INR: [50000, 100000, 200000, 300000],
  },
};

export function requireValue(condition, message) {
  if (!condition) throw Error(message);
}

export function validateSettings(settings, previous = defaultSettings) {
  const { name, currency, features, presets } = settings ?? {};
  requireValue(
    typeof name === 'string' &&
      /^[A-Za-z0-9][A-Za-z0-9 .&'_-]{0,39}$/.test(name.trim()),
    'Enter an English app name of 1 to 40 characters',
  );
  requireValue(
    currencies.includes(currency),
    'Choose a supported default currency',
  );
  requireValue(
    actions.every(action => typeof features?.[action] === 'boolean'),
    'Choose which features to enable',
  );
  requireValue(
    currencies.every(code => {
      const amounts = presets?.[code];
      return (
        Array.isArray(amounts) &&
        amounts.length >= 1 &&
        amounts.length <= maxPresets &&
        new Set(amounts).size === amounts.length &&
        amounts.every(value => Number.isSafeInteger(value) && value > 0)
      );
    }),
    `Enter 1 to ${maxPresets} different, positive deposit presets for each currency`,
  );
  const notes = settings?.instructions ?? previous.instructions;
  requireValue(
    ['deposit', 'withdraw'].every(
      action =>
        typeof notes[action] === 'string' && notes[action].length <= 1000,
    ),
    'Enter deposit and withdrawal instructions of up to 1,000 characters each',
  );
  const traderVisible = settings?.traderVisible ?? previous.traderVisible;
  requireValue(
    typeof traderVisible === 'boolean',
    'Choose whether to show the trader card',
  );
  // Settings saved before this switch existed show the line.
  const traderStatsVisible =
    settings?.traderStatsVisible ?? previous.traderStatsVisible ?? true;
  requireValue(
    typeof traderStatsVisible === 'boolean',
    'Choose whether to show the win rate',
  );
  const stats = {
    ...defaultSettings.traderStats,
    ...(settings?.traderStats ?? previous.traderStats),
  };
  requireValue(
    stats.winRate === null ||
      (Number.isInteger(stats.winRate) &&
        stats.winRate >= 0 &&
        stats.winRate <= 100),
    'Enter a win rate from 0 to 100, or leave it empty',
  );
  requireValue(
    stats.trades === null ||
      (Number.isSafeInteger(stats.trades) &&
        stats.trades >= 0 &&
        stats.trades <= 1000000),
    'Enter a number of trades from 0 to 1,000,000, or leave it empty',
  );
  const chartTitle = settings?.chartTitle ?? previous.chartTitle ?? '';
  requireValue(
    typeof chartTitle === 'string' && chartTitle.length <= 40,
    'Enter a chart title of up to 40 characters',
  );
  return {
    name: name.trim(),
    currency,
    features: Object.fromEntries(
      actions.map(action => [action, features[action]]),
    ),
    instructions: {
      deposit: notes.deposit.trim(),
      withdraw: notes.withdraw.trim(),
    },
    traderVisible,
    traderStatsVisible,
    traderStats: { winRate: stats.winRate, trades: stats.trades },
    chartTitle: chartTitle.trim(),
    presets: Object.fromEntries(currencies.map(code => [code, presets[code]])),
  };
}

export function totals(events) {
  const result = {
    balance: 0n,
    deposit: 0n,
    profit: 0n,
    income: 0n,
    expense: 0n,
    adjustment: 0n,
    withdrawn: 0n,
    reserved: 0n,
  };
  for (const entry of events) {
    if (entry.status === 'declined') continue;
    const amount = BigInt(entry.amount);
    switch (entry.kind) {
      case 'deposit':
        if (entry.status !== 'pending') result.deposit += amount;
        break;
      case 'trade':
        result.profit += amount;
        break;
      case 'income':
        result.income += amount;
        break;
      case 'expense':
        result.expense += amount;
        break;
      case 'adjustment':
        result.adjustment += amount;
        break;
      case 'withdraw':
        result[entry.status === 'pending' ? 'reserved' : 'withdrawn'] += amount;
        break;
    }
  }
  result.netProfit = result.profit + result.income - result.expense;
  result.balance =
    result.deposit + result.netProfit + result.adjustment - result.withdrawn;
  return Object.fromEntries(
    Object.entries(result).map(([key, value]) => {
      const amount = Number(value);
      requireValue(
        Number.isSafeInteger(amount),
        'Wallet amount exceeds the supported range',
      );
      return [key, amount];
    }),
  );
}

export function settleTrade(amount, rate) {
  return (
    Math.sign(rate) *
    Number((BigInt(amount) * BigInt(Math.abs(rate)) + 5000n) / 10000n)
  );
}
