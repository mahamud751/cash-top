import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Switch,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet as S,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { minute, simulatedCandles, timeframes } from './src/Candles';
import { CandleChart, Chart, Icon, IconName, Mark, Orbit } from './src/Visuals';
import { clearSession, loadSession, saveSession } from './src/Session';

import {
  accountingKinds,
  actions,
  currencies,
  defaultSettings,
  estimateTrade,
  inputAmount,
  money,
  parseAmount,
  pnl,
  type AccountingKind,
  type Action,
  type Currency,
  type Entry,
  type Session,
  type Settings,
  type Wallet,
} from './src/Wallet';

type FieldProps = TextInputProps & { label: string };
type Tab = 'Home' | 'Trade' | 'Activity' | 'Admin';
let api = __DEV__ ? 'http://127.0.0.1:4100' : 'https://topup.crazysolve.com';
const ink = '#10201b',
  muted = '#66736e',
  accent = '#0f6b4f',
  mint = '#a9ebc8',
  rose = '#ffb9b4',
  line = '#e6eae8';
const rateText = (r: number) =>
  (r < 0 ? '−' : '+') + (Math.abs(r) / 100).toFixed(2) + '%';
const day = (t: number) =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const titles = {
  deposit: 'Demo bKash deposit',
  withdraw: 'Withdrawal',
  trade: 'Demo trade',
  income: 'Other income',
  expense: 'Expense',
  adjustment: 'Balance adjustment',
};
const depositTitle = (currency: Currency) =>
  currency === 'BDT' ? titles.deposit : 'Demo deposit';
const newToken = () =>
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const nav: Record<Tab, IconName> = {
  Home: 'home',
  Trade: 'trade',
  Activity: 'activity',
  Admin: 'admin',
};
let sessionToken = '';
let onSessionExpired = () => {};
async function request<T = Wallet>(
  route: string,
  body?: object,
  key = '',
): Promise<T> {
  const token = sessionToken;
  const options = {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-pin': key,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  };
  let res;
  try {
    res = await fetch(api + route, options);
  } catch (e) {
    if (
      !__DEV__ ||
      Platform.OS !== 'android' ||
      (body && !route.startsWith('/auth/')) ||
      api.includes('10.0.2.2')
    ) {
      throw e;
    }
    const emulatorApi = 'http://10.0.2.2:4100';
    res = await fetch(emulatorApi + route, options);
    if (res.ok) api = emulatorApi;
  }
  const result = await res.json();
  if (res.status === 401 && token && token === sessionToken) onSessionExpired();
  if (!res.ok) throw Error(result.error);
  return result;
}
function Button({
  label,
  onPress,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      accessibilityState={{ disabled: busy, busy }}
      style={({ pressed }) => [
        s.primary,
        pressed && s.pressed,
        busy && s.disabled,
      ]}
    >
      <Text style={s.primaryText}>{busy ? 'Please wait…' : label}</Text>
    </Pressable>
  );
}
function Field({ label, style, secureTextEntry, ...props }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={[s.inputBox, focused && s.inputFocused]}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#9aa5a0"
          selectionColor={accent}
          {...props}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[s.fieldInput, style]}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Hide password' : 'Show password'}
            hitSlop={8}
            onPress={() => setShown(!shown)}
          >
            <Text style={s.link}>{shown ? 'Hide' : 'Show'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Icon name="activity" color={accent} size={22} />
      </View>
      <Text style={s.body}>{text}</Text>
    </View>
  );
}
const entryValue = (e: Entry) =>
  e.kind === 'withdraw' || e.kind === 'expense' ? -e.amount : e.amount;
const activityFilters = [
  'All',
  'Deposit',
  'Trade',
  'Withdraw',
  'Other',
] as const;
type ActivityFilter = (typeof activityFilters)[number];
function dayLabel(time: number) {
  const date = new Date(time);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Today';
  now.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
function Activity({
  wallet,
  currency,
}: {
  wallet: Wallet;
  currency: Currency;
}) {
  const [filter, setFilter] = useState<ActivityFilter>('All');
  const entries = wallet.events.filter(e =>
    filter === 'All'
      ? true
      : filter === 'Other'
      ? ['income', 'expense', 'adjustment'].includes(e.kind)
      : e.kind === filter.toLowerCase(),
  );
  const groups: { label: string; entries: Entry[] }[] = [];
  for (const e of entries) {
    const label = dayLabel(e.time);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.entries.push(e);
    else groups.push({ label, entries: [e] });
  }
  const values = entries.filter(e => e.status !== 'declined').map(entryValue);
  const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
  const totals = [
    ['Money in', sum(values.filter(v => v > 0)), 'deposit'],
    ['Money out', -sum(values.filter(v => v < 0)), 'withdraw'],
  ] as const;
  return (
    <>
      <View style={s.actions}>
        {totals.map(([label, amount, icon]) => (
          <View key={label} style={s.totalCard}>
            <View style={[s.totalIcon, s[icon]]}>
              <Icon
                name={icon}
                size={17}
                color={icon === 'deposit' ? accent : '#9a4f16'}
              />
            </View>
            <View style={s.grow}>
              <Text style={s.small}>{label}</Text>
              <Text style={s.totalValue} numberOfLines={1} adjustsFontSizeToFit>
                {money(amount, currency)}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={s.filterBar}>
        {activityFilters.map(f => (
          <Pressable
            key={f}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === f }}
            onPress={() => setFilter(f)}
            style={[s.filterItem, filter === f && s.filterActive]}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={[s.filterText, filter === f && s.filterTextActive]}
            >
              {f}
            </Text>
          </Pressable>
        ))}
      </View>
      {groups.map(group => (
        <View key={group.label} style={s.group}>
          <Text style={s.groupLabel}>{group.label}</Text>
          <View style={s.list}>
            {group.entries.map(e => (
              <Row key={e.id} e={e} currency={currency} showTime />
            ))}
          </View>
        </View>
      ))}
      {!entries.length && (
        <View style={s.list}>
          <Empty text="No transactions yet." />
        </View>
      )}
    </>
  );
}
function Row({
  e,
  currency,
  showTime = false,
}: {
  e: Entry;
  currency: Currency;
  showTime?: boolean;
}) {
  const value = entryValue(e);
  const icon =
    e.kind === 'income'
      ? 'deposit'
      : e.kind === 'expense'
      ? 'withdraw'
      : e.kind === 'adjustment'
      ? 'activity'
      : e.kind;
  const title = e.kind === 'deposit' ? depositTitle(currency) : titles[e.kind];
  return (
    <View style={s.row}>
      <View style={[s.iconBox, icon !== 'activity' && s[icon]]}>
        <Icon name={icon} size={19} />
      </View>
      <View style={s.grow}>
        <Text style={s.bold}>
          {e.reverses ? `${title} reversal · #${e.reverses}` : title}
        </Text>
        <View style={s.meta}>
          <Text style={s.small}>
            {showTime
              ? new Date(e.time).toLocaleTimeString('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : day(e.time)}
          </Text>
          <View
            style={[
              s.pill,
              e.status === 'pending' && s.pillPending,
              e.status === 'approved' && s.pillApproved,
              e.status === 'declined' && s.pillDeclined,
            ]}
          >
            <Text
              style={[
                s.pillText,
                e.status === 'approved' && s.credit,
                e.status === 'declined' && s.debit,
              ]}
            >
              {e.status}
            </Text>
          </View>
        </View>
        {showTime && e.kind === 'trade' && !e.reverses && e.stake > 0 && (
          <Text style={s.small}>
            {money(e.stake, currency)} at {rateText(e.rate)}
          </Text>
        )}
        {!!e.note && <Text style={s.small}>{e.note}</Text>}
      </View>
      <Text
        style={[
          s.amount,
          e.status === 'declined'
            ? s.declined
            : value >= 0
            ? s.credit
            : (e.kind === 'trade' || e.kind === 'expense') && s.debit,
        ]}
      >
        {e.status === 'declined'
          ? money(value, currency)
          : pnl(value, currency)}
      </Text>
    </View>
  );
}
function Performance({
  wallet,
  currency,
  tradesOnly = false,
}: {
  wallet: Wallet;
  currency: Currency;
  tradesOnly?: boolean;
}) {
  const [days, range] = useState(7);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days + 1 + i);
    return d.getTime();
  });
  const trades = wallet.events.filter(
    e =>
      e.time >= dates[0] &&
      e.status !== 'declined' &&
      (e.kind === 'trade' ||
        (!tradesOnly && (e.kind === 'income' || e.kind === 'expense'))),
  );
  let total = 0;
  const values = dates.map((t, i) => {
    total += trades
      .filter(e => e.time >= t && e.time < (dates[i + 1] ?? Infinity))
      .reduce((n, e) => n + (e.kind === 'expense' ? -e.amount : e.amount), 0);
    return total;
  });
  return (
    <View style={s.card}>
      <View style={s.between}>
        <Text style={s.bold}>
          {tradesOnly ? 'Trading performance' : 'Profit and loss'}
        </Text>
        <View style={s.segment}>
          {[7, 30].map(d => (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: d === days }}
              onPress={() => range(d)}
              style={[s.range, d === days && s.selected]}
            >
              <Text style={s.tiny}>{d}D</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View>
        <Text style={[s.figure, total < 0 && s.debit]}>
          {pnl(total, currency)}
        </Text>
        <Text style={s.small}>
          Simulated net profit / loss, last {days} days
        </Text>
      </View>
      <Chart
        values={values}
        labels={[day(dates[0]), day(dates[Math.floor(days / 2)]), 'Today']}
      />
    </View>
  );
}
function SimulatedMarket() {
  const [step, setStep] = useState<number>(timeframes[0].step);
  const [now, setNow] = useState(Date.now);
  const [width, setWidth] = useState(0);
  const [selectedTime, setSelectedTime] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), minute / 4);
    return () => clearInterval(timer);
  }, []);
  const candles = simulatedCandles(now, step);
  const found = candles.findIndex(c => c.time === selectedTime);
  const shown = candles[found < 0 ? candles.length - 1 : found];
  const change = ((shown.close - shown.open) / shown.open) * 100;
  const high = Math.max(...candles.map(c => c.high));
  const low = Math.min(...candles.map(c => c.low));
  const time = (t: number) =>
    step >= 1440 * minute
      ? day(t)
      : new Date(t).toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
        });
  return (
    <View style={s.card}>
      <View style={s.between}>
        <Text style={s.bold}>Demo index</Text>
        <View style={s.segment}>
          {timeframes.map(frame => (
            <Pressable
              key={frame.label}
              accessibilityRole="button"
              accessibilityState={{ selected: frame.step === step }}
              onPress={() => {
                setStep(frame.step);
                setSelectedTime(null);
              }}
              style={[s.range, frame.step === step && s.selected]}
            >
              <Text style={s.tiny}>{frame.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={s.simulated}>
        <Text style={s.simulatedText}>Simulated · not market data</Text>
      </View>
      <View>
        <Text style={s.figure}>{shown.close.toFixed(2)}</Text>
        <Text style={[s.small, change < 0 ? s.debit : s.credit]}>
          {(change < 0 ? '−' : '+') + Math.abs(change).toFixed(2)}% this candle
        </Text>
      </View>
      <View style={s.candleArea}>
        <Pressable
          style={s.grow}
          accessibilityRole="image"
          accessibilityLabel={`Simulated candle chart from ${low.toFixed(
            2,
          )} to ${high.toFixed(2)}`}
          onLayout={e => setWidth(e.nativeEvent.layout.width)}
          onPress={e => {
            if (!width) return;
            const index = Math.floor(
              (e.nativeEvent.locationX / width) * candles.length,
            );
            const tapped = candles[index]?.time ?? null;
            setSelectedTime(tapped === selectedTime ? null : tapped);
          }}
        >
          <View pointerEvents="none">
            <CandleChart
              candles={candles}
              selected={found < 0 ? null : found}
            />
          </View>
        </Pressable>
        <View style={s.axis}>
          {[high, (high + low) / 2, low].map((price, i) => (
            <Text key={i} style={s.axisText}>
              {price.toFixed(2)}
            </Text>
          ))}
        </View>
      </View>
      <View style={s.ohlc}>
        <Text style={s.axisText}>{time(candles[0].time)}</Text>
        <Text style={s.axisText}>{time(candles[candles.length - 1].time)}</Text>
      </View>
      <View style={s.ohlc}>
        {(['open', 'high', 'low', 'close'] as const).map(part => (
          <View key={part}>
            <Text style={s.axisText}>
              {part[0].toUpperCase() + part.slice(1)}
            </Text>
            <Text style={s.amount}>{shown[part].toFixed(2)}</Text>
          </View>
        ))}
      </View>
      <Text style={s.small}>
        For illustration only. This chart does not decide demo trade results;
        the simulation rate above does.
      </Text>
    </View>
  );
}
function CurrencyChoices({
  value,
  onChange,
  disabled,
}: {
  value: Currency;
  onChange: (currency: Currency) => void;
  disabled?: boolean;
}) {
  return (
    <View style={s.segmentWide}>
      {currencies.map(code => (
        <Pressable
          key={code}
          accessibilityRole="button"
          accessibilityState={{ selected: value === code, disabled }}
          disabled={disabled}
          onPress={() => onChange(code)}
          style={[s.segmentItem, value === code && s.segmentActive]}
        >
          <Text style={[s.segmentText, value === code && s.segmentTextActive]}>
            {code}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

type AdminMutation = (
  route: string,
  body: object,
  success?: (wallet: Wallet) => void,
) => Promise<void>;

function AdminSettings({
  settings,
  busy,
  mutate,
}: {
  settings: Settings;
  busy: boolean;
  mutate: AdminMutation;
}) {
  const [draft, setDraft] = useState<Settings | null>(null);
  const current = draft ?? settings;
  const [presets, setPresets] = useState<Partial<Record<Currency, string>>>({});
  const [base, setBase] = useState<Settings | null>(null);
  function beginEdit() {
    if (!base) setBase(settings);
  }
  function update(changes: Partial<Settings>) {
    beginEdit();
    setDraft({ ...current, ...changes });
  }
  function save() {
    const amounts = { ...current.presets };
    for (const code of currencies) {
      if (presets[code] !== undefined)
        amounts[code] = presets[code]!.split(',').map(value =>
          parseAmount(value, code),
        );
    }
    if (
      currencies.some(
        code =>
          amounts[code].length !== 4 ||
          new Set(amounts[code]).size !== 4 ||
          amounts[code].some(
            value => !Number.isSafeInteger(value) || value <= 0,
          ),
      )
    ) {
      setValidation('Enter four distinct positive amounts for each currency.');
      return;
    }
    setValidation('');
    mutate(
      '/admin/settings',
      {
        settings: { ...current, presets: amounts },
        previousSettings: base ?? settings,
      },
      reset,
    );
  }
  const [validation, setValidation] = useState('');
  function reset() {
    setDraft(null);
    setPresets({});
    setBase(null);
    setValidation('');
  }
  return (
    <View style={s.card}>
      <Text style={s.section}>App settings</Text>
      <Text style={s.bold}>App name</Text>
      <TextInput
        accessibilityLabel="App name"
        value={current.name}
        maxLength={40}
        editable={!busy}
        onChangeText={name => update({ name })}
        style={s.input}
      />
      <Text style={s.bold}>Default wallet currency</Text>
      <CurrencyChoices
        value={current.currency}
        onChange={currency => update({ currency })}
        disabled={busy}
      />
      {actions.map((action, index) => (
        <View style={s.between} key={action}>
          <Text style={s.bold}>
            {['Deposits', 'Withdrawals', 'Trading'][index]}
          </Text>
          <Switch
            accessibilityLabel={`Enable ${
              ['deposits', 'withdrawals', 'trading'][index]
            }`}
            value={current.features[action]}
            disabled={busy}
            onValueChange={value =>
              update({ features: { ...current.features, [action]: value } })
            }
          />
        </View>
      ))}
      <Text style={s.bold}>Deposit presets</Text>
      <Text style={s.small}>
        Enter four amounts per currency, separated by commas.
      </Text>
      {currencies.map(code => (
        <View key={code}>
          <Text style={s.small}>{code}</Text>
          <TextInput
            accessibilityLabel={`${code} deposit presets`}
            value={
              presets[code] ??
              current.presets[code]
                .map(value => inputAmount(value, code))
                .join(', ')
            }
            onChangeText={value => {
              beginEdit();
              setPresets({ ...presets, [code]: value });
            }}
            editable={!busy}
            style={s.input}
          />
        </View>
      ))}
      {!!validation && (
        <Text accessibilityRole="alert" style={s.error}>
          {validation}
        </Text>
      )}
      <Button label="Save settings" onPress={save} busy={busy} />
      {!!base && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={reset}>
          <Text style={s.link}>Discard changes</Text>
        </Pressable>
      )}
    </View>
  );
}

function AdminAccounting({
  wallet,
  currency,
  busy,
  mutate,
  error,
}: {
  wallet: Wallet;
  currency: Currency;
  busy: boolean;
  mutate: AdminMutation;
  error: React.ReactNode;
}) {
  const [kind, setKind] = useState<AccountingKind>('deposit');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [reverseId, setReverseId] = useState<number | null>(null);
  const [reverseNote, setReverseNote] = useState('');
  const [validation, setValidation] = useState('');
  const reversed = new Set(wallet.events.map(e => e.reverses));
  const summary = [
    ['Deposits', wallet.deposit],
    ['Trading P/L', wallet.profit],
    ['Other income', wallet.income ?? 0],
    ['Expenses', wallet.expense ?? 0],
    ['Net P/L', wallet.netProfit ?? wallet.profit],
    ['Balance adjustments', wallet.adjustment ?? 0],
    ['Withdrawn', wallet.withdrawn ?? 0],
    ['Reserved for withdrawal', wallet.reserved ?? 0],
    ['Available balance', wallet.balance],
  ] as const;
  function addEntry() {
    const value = parseAmount(amount, currency);
    if (
      !Number.isSafeInteger(value) ||
      (value <= 0 && !(kind === 'adjustment' && value < 0)) ||
      !note.trim()
    ) {
      setValidation('Enter a valid amount and a reason.');
      return;
    }
    setValidation('');
    mutate('/admin/entry', { kind, amount: value, note: note.trim() }, () => {
      setAmount('');
      setNote('');
    });
  }
  return (
    <>
      <View style={s.card}>
        <Text style={s.section}>Accounting · {currency}</Text>
        {summary.map(([label, value]) => (
          <View key={label} style={s.between}>
            <Text style={s.body}>{label}</Text>
            <Text style={s.bold}>
              {value < 0 ? '−' : ''}
              {money(value, currency)}
            </Text>
          </View>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.section}>Record an entry</Text>
        <View style={s.filters}>
          {accountingKinds.map((value, index) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === value }}
              disabled={busy}
              style={[s.chip, kind === value && s.activeChip]}
              onPress={() => setKind(value)}
            >
              <Text style={s.bold}>
                {['Deposit', 'Income', 'Expense', 'Adjustment'][index]}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          accessibilityLabel={`Accounting amount in ${currency}`}
          placeholder={`Amount in ${currency}`}
          value={amount}
          editable={!busy}
          onChangeText={setAmount}
          style={s.input}
        />
        <TextInput
          accessibilityLabel="Accounting reason"
          placeholder="Reason"
          value={note}
          editable={!busy}
          onChangeText={setNote}
          maxLength={200}
          style={s.input}
        />
        {!!validation && (
          <Text accessibilityRole="alert" style={s.error}>
            {validation}
          </Text>
        )}
        {error}
        <Button label="Record entry" onPress={addEntry} busy={busy} />
      </View>
      <View style={s.card}>
        <Text style={s.section}>Transaction ledger</Text>
        {!wallet.events.length && (
          <Text style={s.body}>No transactions yet.</Text>
        )}
        {wallet.events.map(entry => (
          <View key={entry.id}>
            <Text style={s.small}>Transaction #{entry.id}</Text>
            <Row e={entry} currency={currency} />
            {reversed.has(entry.id) && <Text style={s.small}>Reversed</Text>}
            {!entry.reverses &&
              !reversed.has(entry.id) &&
              ['completed', 'approved'].includes(entry.status) &&
              (reverseId === entry.id ? (
                <>
                  <TextInput
                    accessibilityLabel="Reversal reason"
                    placeholder="Reason for reversal"
                    value={reverseNote}
                    editable={!busy}
                    onChangeText={setReverseNote}
                    maxLength={200}
                    style={s.input}
                  />
                  {error}
                  <Button
                    label="Confirm reversal"
                    busy={busy}
                    onPress={() =>
                      mutate(
                        '/admin/reverse',
                        { id: entry.id, note: reverseNote.trim() },
                        () => setReverseId(null),
                      )
                    }
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => setReverseId(null)}
                  >
                    <Text style={s.link}>Cancel reversal</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setReverseId(entry.id);
                    setReverseNote('');
                  }}
                >
                  <Text style={s.link}>Reverse transaction #{entry.id}</Text>
                </Pressable>
              ))}
          </View>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.section}>Admin audit history</Text>
        {!wallet.audit?.length && (
          <Text style={s.body}>No admin changes yet.</Text>
        )}
        {wallet.audit?.map(entry => (
          <View key={entry.id}>
            <Text style={s.bold}>{entry.action}</Text>
            <Text style={s.small}>
              {new Date(entry.time).toLocaleString('en-GB')} · {entry.currency}{' '}
              · Administrator
            </Text>
            <Text style={s.body}>{entry.detail}</Text>
          </View>
        ))}
      </View>
    </>
  );
}
function SignIn({
  notice,
  onSignIn,
}: {
  notice: string;
  onSignIn: (session: Session) => void;
}) {
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onSignIn(
        await request<Session>(registering ? '/auth/register' : '/auth/login', {
          email,
          password,
          ...(registering ? { name, phone } : {}),
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again');
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={s.app}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.grow}
      >
        <ScrollView
          contentContainerStyle={s.page}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.authBrand}>
            <Mark />
            <Text style={s.logo}>{defaultSettings.name}</Text>
            <View style={s.spacer} />
            <View style={s.demo}>
              <View style={s.dot} />
              <Text style={s.tiny}>Demo</Text>
            </View>
          </View>
          <View style={s.authHead}>
            <Text style={s.title}>
              {registering ? 'Create account' : 'Welcome back'}
            </Text>
            <Text style={s.body}>
              This is a demo wallet. All funds and trades are simulated.
            </Text>
          </View>
          <View style={s.form}>
            {registering && (
              <Field
                label="Name"
                placeholder="Full name"
                autoCapitalize="words"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChangeText={setName}
              />
            )}
            <Field
              label="Email"
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              maxLength={254}
              value={email}
              onChangeText={setEmail}
            />
            {registering && (
              <Field
                label="Phone"
                placeholder="Phone number"
                keyboardType="phone-pad"
                autoComplete="tel"
                value={phone}
                onChangeText={setPhone}
              />
            )}
            <Field
              label="Password"
              placeholder="At least 8 characters"
              secureTextEntry
              autoCapitalize="none"
              autoComplete={registering ? 'new-password' : 'current-password'}
              value={password}
              onChangeText={setPassword}
            />
            {error ? (
              <Text accessibilityRole="alert" style={s.error}>
                {error}
              </Text>
            ) : null}
            <Button
              label={registering ? 'Create demo account' : 'Continue'}
              busy={busy}
              onPress={submit}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setRegistering(!registering);
                setError('');
              }}
            >
              <Text style={[s.link, s.centerText]}>
                {registering
                  ? 'Already have an account? Sign in'
                  : 'New here? Create an account'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
function Dashboard({ onSignOut }: { onSignOut: () => void }) {
  const [selection, selectCurrency] = useState<Currency | null>(null);
  const [tab, setTab] = useState<Tab>('Home'),
    [wallet, setWallet] = useState<Wallet | null>(null),
    [problem, setProblem] = useState(''),
    [refreshing, setRefresh] = useState(false),
    [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Action | null>(null),
    [amount, setAmount] = useState('500'),
    [key, setKey] = useState(''),
    [admin, setAdmin] = useState(false),
    [userId, setUserId] = useState(0),
    [percent, setPercent] = useState(''),
    [hidden, hide] = useState(false),
    [error, setError] = useState('');
  const submission = useRef({ details: '', token: '' });
  const adminSubmission = useRef({ details: '', token: '' });
  const lock = useRef(false),
    epoch = useRef(0);
  const settings = wallet?.settings ?? defaultSettings;
  const currency = selection ?? settings.currency;
  // Only the Admin tab shows the selected user's wallet.
  const adminKey = admin && tab === 'Admin' ? key : '';
  const pendingRefresh = useRef<number | null>(null);
  const actionCurrency = useRef<Currency | null>(null);
  const refresh = useCallback(
    async (showSpinner = true) => {
      if (
        lock.current ||
        (!showSpinner && pendingRefresh.current === epoch.current)
      )
        return;
      const n = ++epoch.current;
      pendingRefresh.current = n;
      if (showSpinner) setRefresh(true);
      try {
        const route = adminKey ? '/admin/audit' : '/wallet';
        const load = (code: Currency) =>
          request(
            `${route}?currency=${code}${adminKey ? `&userId=${userId}` : ''}`,
            undefined,
            adminKey,
          );
        let w = await load(currency);
        const target = selection ?? w.settings?.currency ?? currency;
        if (target !== currency) w = await load(target);
        if (n === epoch.current) {
          setWallet(w);
          setProblem('');
        }
      } catch (e) {
        if (n !== epoch.current) return;
        if (
          adminKey &&
          e instanceof Error &&
          e.message === 'Incorrect admin key'
        ) {
          setAdmin(false);
          setWallet(null);
          setKey('');
          setError('The admin key has expired. Unlock the console again.');
        } else if (showSpinner) {
          setProblem(
            'Cannot reach the demo server. Start npm run server and retry.',
          );
        }
      } finally {
        if (pendingRefresh.current === n) pendingRefresh.current = null;
        if (n === epoch.current) setRefresh(false);
      }
    },
    [adminKey, currency, selection, userId],
  );
  const invalidateRefresh = useCallback(() => {
    epoch.current++;
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh(false);
    }, 4000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh(false);
    });
    return () => {
      clearInterval(timer);
      listener.remove();
      invalidateRefresh();
    };
  }, [refresh, invalidateRefresh]);
  async function mutate(
    route: string,
    body: object,
    success: (next: Wallet) => void = () => {},
  ) {
    if (lock.current) return;
    lock.current = true;
    epoch.current++;
    setRefresh(false);
    setBusy(true);
    setError('');
    try {
      const privileged = route.startsWith('/admin/');
      let payload: {
        currency: Currency;
        requestId?: string;
        userId?: number;
      } = {
        ...body,
        currency,
        ...(privileged ? { userId } : {}),
      };
      if (privileged && route !== '/admin/unlock') {
        const details = JSON.stringify([route, payload]);
        if (details !== adminSubmission.current.details) {
          adminSubmission.current = { details, token: newToken() };
        }
        payload = { ...payload, requestId: adminSubmission.current.token };
      }
      const w = await request(route, payload, privileged ? key : '');
      epoch.current++;
      setWallet(w);
      setProblem('');
      if (privileged) adminSubmission.current.details = '';
      success(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function changeCurrency(code: Currency) {
    if (lock.current || code === currency) return;
    epoch.current++;
    setAction(null);
    setError('');
    selectCurrency(code);
  }
  function open(a: Action) {
    setError('');
    submission.current.details = '';
    actionCurrency.current = currency;
    setAmount(
      a === 'deposit'
        ? inputAmount(settings.presets[currency][0], currency)
        : '',
    );
    setAction(a);
  }
  function submit() {
    if (!action || !wallet || actionCurrency.current !== currency) return;
    const p = parseAmount(amount, currency);
    if (!Number.isSafeInteger(p) || p <= 0) {
      setError(`Enter a valid positive amount in ${currency}.`);
      return;
    }
    const details = JSON.stringify([action, currency, p, wallet.rate]);
    if (submission.current.details !== details) {
      submission.current = {
        details,
        token: newToken(),
      };
    }
    mutate(
      '/' + action,
      { amount: p, rate: wallet.rate, requestId: submission.current.token },
      () => {
        setAction(null);
        Alert.alert(
          action === 'withdraw'
            ? 'Withdrawal requested'
            : action === 'deposit'
            ? 'Demo deposit added'
            : 'Demo trade settled',
          action === 'withdraw'
            ? 'Your funds are reserved for admin review.'
            : 'Your wallet and activity are updated.',
        );
      },
    );
  }
  function selectUser(id: number) {
    if (lock.current || id === userId) return;
    epoch.current++;
    setError('');
    setWallet(null);
    setUserId(id);
  }
  function move(t: Tab) {
    if (lock.current) return;
    if (admin && (t === 'Admin') !== (tab === 'Admin')) {
      epoch.current++;
      setWallet(null);
    }
    setTab(t);
    setError('');
  }
  const pending =
    wallet?.events.filter(
      e => e.kind === 'withdraw' && e.status === 'pending',
    ) || [];
  const err = error ? (
    <Text accessibilityRole="alert" style={s.error}>
      {error}
    </Text>
  ) : null;
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.app}>
      <StatusBar barStyle="dark-content" />
      <View style={s.header}>
        <View style={s.brand}>
          <Mark />
          <Text style={s.logo} numberOfLines={1} adjustsFontSizeToFit>
            {settings.name}
          </Text>
        </View>
        <View style={s.demo}>
          <View style={s.dot} />
          <Text style={s.tiny}>Demo wallet</Text>
        </View>
        <Pressable accessibilityRole="button" hitSlop={9} onPress={onSignOut}>
          <Text style={[s.link, s.signOut]}>Sign out</Text>
        </Pressable>
      </View>
      <ScrollView
        key={tab}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => refresh()} />
        }
      >
        {tab === 'Home' && !!wallet?.name && (
          <Text style={s.greeting} numberOfLines={1}>
            Hi, {wallet.name}
          </Text>
        )}
        <Text style={s.title}>
          {tab === 'Home'
            ? 'Wallet overview'
            : tab === 'Trade'
            ? 'Trade desk'
            : tab === 'Activity'
            ? 'Wallet activity'
            : 'Admin console'}
        </Text>
        <CurrencyChoices
          value={currency}
          onChange={changeCurrency}
          disabled={busy}
        />
        {problem ? (
          <View style={s.card}>
            <Text style={s.body}>{problem}</Text>
            <Button label="Retry" onPress={() => refresh()} />
          </View>
        ) : null}
        {(!wallet || (wallet.currency ?? 'BDT') !== currency) && !problem ? (
          <ActivityIndicator color={accent} />
        ) : null}
        {wallet && (wallet.currency ?? 'BDT') === currency && (
          <>
            {tab === 'Home' && (
              <>
                <View style={s.hero}>
                  <View pointerEvents="none" style={s.art}>
                    <Orbit />
                  </View>
                  <View style={s.heroLabel}>
                    <Text style={s.light}>Available balance</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Toggle balance visibility"
                      hitSlop={9}
                      onPress={() => hide(!hidden)}
                    >
                      <Icon name="eye" size={17} color="#c9ddd4" />
                    </Pressable>
                  </View>
                  <Text
                    style={s.balance}
                    adjustsFontSizeToFit
                    numberOfLines={1}
                  >
                    {hidden ? '••••••' : money(wallet.balance, currency)}
                  </Text>
                  <View style={s.heroBottom}>
                    <View>
                      <Text style={s.light}>Total deposits</Text>
                      <Text style={s.heroValue}>
                        {hidden ? '••••' : money(wallet.deposit, currency)}
                      </Text>
                    </View>
                    <View style={s.rule} />
                    <View>
                      <Text style={s.light}>Net P/L</Text>
                      <Text
                        style={[
                          s.heroValue,
                          (wallet.netProfit ?? wallet.profit) < 0
                            ? s.heroLoss
                            : s.heroGain,
                        ]}
                      >
                        {hidden
                          ? '••••'
                          : pnl(wallet.netProfit ?? wallet.profit, currency)}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={s.actions}>
                  {actions.map(
                    (a, i) =>
                      settings.features[a] && (
                        <Pressable
                          accessibilityRole="button"
                          key={a}
                          onPress={() =>
                            a === 'trade' ? move('Trade') : open(a)
                          }
                          style={({ pressed }) => [
                            s.quick,
                            pressed && s.pressed,
                          ]}
                        >
                          <View style={s.quickIcon}>
                            <Icon name={a} color={accent} size={21} />
                          </View>
                          <Text style={s.bold}>
                            {['Deposit', 'Withdraw', 'Trade'][i]}
                          </Text>
                        </Pressable>
                      ),
                  )}
                </View>
                <Performance wallet={wallet} currency={currency} />
                <View style={s.between}>
                  <Text style={s.section}>Recent activity</Text>
                  <Pressable onPress={() => move('Activity')}>
                    <Text style={s.link}>View all ›</Text>
                  </Pressable>
                </View>
                <View style={s.list}>
                  {wallet.events.slice(0, 3).map(e => (
                    <Row key={e.id} e={e} currency={currency} />
                  ))}
                  {!wallet.events.length && <Empty text="No activity yet." />}
                </View>
              </>
            )}
            {tab === 'Trade' && (
              <>
                <View style={s.darkCard}>
                  <Text style={s.light}>Admin-set simulation rate</Text>
                  <Text
                    style={[
                      s.balance,
                      wallet.rate < 0 ? s.heroLoss : s.heroGain,
                    ]}
                  >
                    {rateText(wallet.rate)}
                  </Text>
                  <Text style={s.light}>
                    Each demo trade settles immediately at the displayed rate.
                  </Text>
                </View>
                {settings.features.trade ? (
                  <Button
                    label="Place demo trade"
                    onPress={() => open('trade')}
                  />
                ) : (
                  <Text style={s.body}>
                    Trading is disabled by the administrator.
                  </Text>
                )}
                <SimulatedMarket />
                <Performance wallet={wallet} currency={currency} tradesOnly />
              </>
            )}
            {tab === 'Activity' && (
              <Activity wallet={wallet} currency={currency} />
            )}
            {tab === 'Admin' &&
              (!admin ? (
                <View style={s.card}>
                  <Icon name="admin" color={accent} size={30} />
                  <Text style={s.section}>Administrator access</Text>
                  <Text style={s.body}>
                    Use your admin key to manage accounting and app settings.
                  </Text>
                  <Field
                    label="Admin key"
                    placeholder="Enter your admin key"
                    secureTextEntry
                    autoCapitalize="none"
                    value={key}
                    onChangeText={setKey}
                  />
                  {err}
                  <Button
                    label="Unlock console"
                    busy={busy}
                    onPress={() =>
                      mutate('/admin/unlock', {}, next => {
                        setAdmin(true);
                        setPercent(String(next.rate / 100));
                      })
                    }
                  />
                </View>
              ) : (
                <>
                  {err}
                  <View style={s.card}>
                    <Text style={s.section}>User wallet</Text>
                    <View style={s.filters}>
                      {wallet.users?.map(u => (
                        <Pressable
                          key={u.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: u.id === userId }}
                          disabled={busy}
                          onPress={() => selectUser(u.id)}
                          style={[s.chip, u.id === userId && s.activeChip]}
                        >
                          <Text style={s.bold}>
                            {(u.name || u.email) +
                              (u.pending ? ` · ${u.pending} pending` : '')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {wallet.users
                      ?.filter(u => u.id === userId && u.email)
                      .map(u => (
                        <Text key={u.id} selectable style={s.body}>
                          {[u.name, u.email, u.phone]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      ))}
                    <Text style={s.small}>
                      Pending counts cover all currencies.
                    </Text>
                  </View>
                  <AdminSettings
                    settings={settings}
                    busy={busy}
                    mutate={mutate}
                  />
                  <View style={s.card}>
                    <View style={s.between}>
                      <Text style={s.section}>Trade return</Text>
                      <Pressable
                        onPress={() => {
                          if (lock.current) return;
                          epoch.current++;
                          setWallet(null);
                          setAdmin(false);
                          setKey('');
                        }}
                      >
                        <Text style={s.link}>Lock console</Text>
                      </Pressable>
                    </View>
                    <Text style={s.body}>
                      Current rate {rateText(wallet.rate)}. Enter a positive
                      percentage for profit or a negative percentage for loss.
                    </Text>
                    <TextInput
                      accessibilityLabel="Trade return percentage"
                      style={s.input}
                      value={percent}
                      onChangeText={setPercent}
                      placeholder="e.g. −5"
                    />
                    <Button
                      label="Save rate"
                      busy={busy}
                      onPress={() => {
                        if (!/^[+-]?\d+(\.\d{1,2})?$/.test(percent.trim()))
                          return setError(
                            'Enter a signed rate with up to two decimals.',
                          );
                        mutate(
                          '/admin/rate',
                          { rate: Math.round(Number(percent) * 100) },
                          () => Alert.alert('Demo rate updated'),
                        );
                      }}
                    />
                    {err}
                  </View>
                  <Text style={s.section}>
                    Withdrawal requests · {pending.length}
                  </Text>
                  {pending.length === 0 ? (
                    <Text style={s.body}>No requests awaiting review.</Text>
                  ) : (
                    pending.map(e => (
                      <View style={s.card} key={e.id}>
                        <Row e={e} currency={currency} />
                        <View style={s.actions}>
                          {(['approved', 'declined'] as const).map(status => (
                            <Pressable
                              key={status}
                              disabled={busy}
                              style={s.chip}
                              onPress={() =>
                                mutate(
                                  '/admin/review',
                                  { id: e.id, status },
                                  () => {},
                                )
                              }
                            >
                              <Text style={s.bold}>
                                {status === 'approved' ? 'Approve' : 'Decline'}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ))
                  )}
                  <AdminAccounting
                    key={`${userId}:${currency}`}
                    wallet={wallet}
                    currency={currency}
                    busy={busy}
                    mutate={mutate}
                    error={err}
                  />
                </>
              ))}
          </>
        )}
      </ScrollView>
      <SafeAreaView edges={['bottom']} style={s.nav}>
        {(Object.keys(nav) as Tab[]).map(t => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => move(t)}
            style={s.navItem}
          >
            <View style={[s.navIcon, tab === t && s.navActive]}>
              <Icon
                name={nav[t]}
                color={tab === t ? accent : muted}
                size={20}
              />
            </View>
            <Text style={[s.tiny, { color: tab === t ? accent : muted }]}>
              {t}
            </Text>
          </Pressable>
        ))}
      </SafeAreaView>
      <Modal
        visible={action !== null && actionCurrency.current === currency}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busy) setAction(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.overlay}
        >
          <SafeAreaView edges={['bottom']} style={s.sheet}>
            <View style={s.handle} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.sheetContent}
            >
              <View style={s.between}>
                <Text style={s.section}>
                  {action === 'deposit'
                    ? depositTitle(currency)
                    : action
                    ? titles[action]
                    : ''}
                </Text>
                <Pressable
                  accessibilityLabel="Close"
                  disabled={busy}
                  onPress={() => setAction(null)}
                >
                  <Icon name="close" />
                </Pressable>
              </View>
              <Text style={s.sheetNote}>
                {action === 'deposit'
                  ? 'Choose a preset to add simulated funds.'
                  : action === 'trade'
                  ? 'Your demo trade uses the admin-set return shown below.'
                  : 'Funds are held until the admin reviews your demo request.'}
              </Text>
              {action === 'deposit' ? (
                <View style={s.presets}>
                  {settings.presets[currency].map(n => (
                    <Pressable
                      key={n}
                      onPress={() => setAmount(inputAmount(n, currency))}
                      style={[
                        s.preset,
                        amount === inputAmount(n, currency) && s.activeChip,
                      ]}
                    >
                      <Text style={s.presetText}>{money(n, currency)}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <>
                  <Field
                    label={`Amount in ${currency}`}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    style={s.amountInput}
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <Text style={s.small}>
                    Available {money(wallet?.balance || 0, currency)}
                  </Text>
                </>
              )}
              {action === 'trade' && wallet && (
                <Text style={s.sheetNote}>
                  Return {rateText(wallet.rate)} · Estimated P/L{' '}
                  {pnl(
                    estimateTrade(parseAmount(amount, currency), wallet.rate),
                    currency,
                  )}
                </Text>
              )}
              {err}
              <Button
                label={
                  action === 'deposit'
                    ? 'Add ' +
                      money(parseAmount(amount, currency) || 0, currency) +
                      ' demo funds'
                    : action === 'trade'
                    ? 'Confirm demo trade'
                    : 'Submit request'
                }
                onPress={submit}
                busy={busy}
              />
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const end = useCallback((message: string) => {
    sessionToken = '';
    setNotice(message);
    setSession(null);
    clearSession().catch(() =>
      Alert.alert(
        'Saved sign-in not removed',
        'This device could not remove the saved sign-in.',
      ),
    );
  }, []);
  useEffect(() => {
    onSessionExpired = () => end('Your session expired. Sign in again.');
    let mounted = true;
    loadSession().then(saved => {
      if (!mounted) return;
      if (saved) {
        sessionToken = saved.token;
        setSession(saved);
      }
      setLoading(false);
    });
    return () => {
      mounted = false;
      onSessionExpired = () => {};
      sessionToken = '';
    };
  }, [end]);
  return (
    <SafeAreaProvider>
      {loading ? (
        <SafeAreaView style={[s.app, s.center]}>
          <ActivityIndicator color={accent} />
        </SafeAreaView>
      ) : session ? (
        <Dashboard
          key={session.token}
          onSignOut={() => {
            request('/auth/logout', {}).catch(() => {});
            end('');
          }}
        />
      ) : (
        <SignIn
          notice={notice}
          onSignIn={next => {
            sessionToken = next.token;
            setSession(next);
            saveSession(next).catch(() =>
              Alert.alert(
                'Sign-in not saved',
                'You are signed in, but will need to sign in again next time.',
              ),
            );
          }}
        />
      )}
    </SafeAreaProvider>
  );
}
const s = S.create({
  app: { flex: 1, backgroundColor: '#f5f7f6' },
  center: { justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  spacer: { flex: 1 },
  page: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 32, gap: 16 },
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  brand: {
    flex: 1,
    marginRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    flexShrink: 1,
    color: ink,
    fontWeight: '800',
    fontSize: 22,
    letterSpacing: -0.7,
  },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
    backgroundColor: '#e2f1e9',
    borderRadius: 20,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: accent },
  signOut: { marginLeft: 12 },
  // Sign in
  authBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  authHead: { gap: 8, marginTop: 28, marginBottom: 6 },
  form: { gap: 16 },
  // Type
  greeting: { color: muted, fontSize: 15, marginBottom: -12 },
  title: { fontSize: 29, letterSpacing: -1, fontWeight: '700', color: ink },
  section: { color: ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.4 },
  bold: { color: ink, fontSize: 14, fontWeight: '600' },
  body: { fontSize: 14, lineHeight: 21, color: muted },
  small: { color: muted, fontSize: 12.5, lineHeight: 18 },
  tiny: { color: ink, fontSize: 11.5, fontWeight: '600' },
  light: { color: '#c9ddd4', fontSize: 13, lineHeight: 19 },
  link: { color: accent, fontWeight: '600', fontSize: 14, paddingVertical: 6 },
  error: {
    color: '#a32a2a',
    backgroundColor: '#fdeeed',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13.5,
    lineHeight: 19,
    overflow: 'hidden',
  },
  amount: {
    color: ink,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  credit: { color: accent },
  debit: { color: '#a32a2a' },
  // Hero
  hero: {
    padding: 22,
    borderRadius: 26,
    backgroundColor: '#0b3b2e',
    overflow: 'hidden',
  },
  darkCard: {
    backgroundColor: '#0b3b2e',
    padding: 22,
    borderRadius: 26,
    gap: 6,
  },
  art: { position: 'absolute', top: -30, right: -44, opacity: 0.38 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  balance: {
    fontSize: 40,
    letterSpacing: -1.4,
    fontWeight: '700',
    color: '#fff',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  heroBottom: {
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: S.hairlineWidth,
    borderColor: '#4d7567',
    flexDirection: 'row',
    gap: 22,
    alignItems: 'center',
  },
  heroValue: { fontSize: 16, fontWeight: '700', color: '#fff', marginTop: 2 },
  heroGain: { color: mint },
  heroLoss: { color: rose },
  rule: { width: S.hairlineWidth, height: 30, backgroundColor: '#4d7567' },
  // Actions
  actions: { flexDirection: 'row', gap: 10 },
  quick: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 16,
    gap: 9,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: line,
  },
  quickIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e2f1e9',
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.55 },
  primary: {
    minHeight: 54,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { fontWeight: '700', fontSize: 16, color: '#fff' },
  // Cards and lists
  card: {
    backgroundColor: '#fff',
    borderColor: line,
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    gap: 12,
  },
  between: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  figure: {
    color: ink,
    fontSize: 27,
    letterSpacing: -0.8,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  list: {
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: line,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: -S.hairlineWidth,
    borderTopWidth: S.hairlineWidth,
    borderColor: line,
  },
  iconBox: {
    height: 42,
    width: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef1f0',
  },
  deposit: { backgroundColor: '#e2f1e9' },
  withdraw: { backgroundColor: '#fbeee3' },
  trade: { backgroundColor: '#e6eef8' },
  grow: { flex: 1, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: '#eef1f0',
  },
  pillPending: { backgroundColor: '#fdf0d3' },
  pillApproved: { backgroundColor: '#e2f1e9' },
  declined: { color: muted, textDecorationLine: 'line-through' },
  candleArea: { flexDirection: 'row', gap: 8 },
  axis: { justifyContent: 'space-between', paddingVertical: 1 },
  axisText: { color: muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  ohlc: { flexDirection: 'row', justifyContent: 'space-between' },
  simulated: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    backgroundColor: '#fdf0d3',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  simulatedText: { color: '#6b4a00', fontSize: 11.5, fontWeight: '700' },
  pillDeclined: { backgroundColor: '#fde3e1' },
  pillText: {
    color: '#42504a',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e2f1e9',
  },
  // Choices
  segment: {
    flexDirection: 'row',
    backgroundColor: '#eef1f0',
    padding: 3,
    borderRadius: 11,
  },
  range: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  selected: { backgroundColor: '#fff' },
  segmentWide: {
    flexDirection: 'row',
    backgroundColor: '#e9edeb',
    padding: 4,
    borderRadius: 14,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 11,
  },
  segmentActive: { backgroundColor: '#fff' },
  segmentText: { color: muted, fontSize: 14, fontWeight: '600' },
  segmentTextActive: { color: ink },
  filters: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: 15,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: line,
  },
  activeChip: { backgroundColor: '#e2f1e9', borderColor: accent },
  totalCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    backgroundColor: '#fff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: line,
  },
  totalIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalValue: {
    color: ink,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  filterBar: { flexDirection: 'row', gap: 6 },
  filterItem: {
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: line,
  },
  filterActive: { backgroundColor: accent, borderColor: accent },
  filterText: { color: muted, fontSize: 13, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  group: { gap: 8 },
  groupLabel: {
    color: muted,
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  preset: {
    flexGrow: 1,
    flexBasis: '45%',
    alignItems: 'center',
    paddingVertical: 18,
    borderRadius: 16,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: line,
  },
  presetText: { color: ink, fontSize: 16, fontWeight: '700' },
  // Inputs
  field: { gap: 7 },
  fieldLabel: { color: ink, fontSize: 13.5, fontWeight: '600' },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#dce2df',
    borderRadius: 15,
  },
  inputFocused: { borderColor: accent },
  fieldInput: {
    flex: 1,
    minHeight: 52,
    paddingVertical: 0,
    color: ink,
    fontSize: 16,
  },
  amountInput: { fontSize: 26, fontWeight: '700', minHeight: 64 },
  input: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#dce2df',
    borderRadius: 14,
    paddingHorizontal: 15,
    minHeight: 50,
    color: ink,
    fontSize: 16,
  },
  // Navigation
  nav: {
    paddingTop: 8,
    paddingBottom: 6,
    borderTopWidth: S.hairlineWidth,
    borderColor: line,
    backgroundColor: '#fff',
    flexDirection: 'row',
  },
  navItem: { alignItems: 'center', flex: 1, gap: 3 },
  navIcon: {
    borderRadius: 16,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 5,
  },
  navActive: { backgroundColor: '#e2f1e9', borderRadius: 16 },
  // Sheet
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: '#07120e80',
  },
  sheet: {
    backgroundColor: '#f5f7f6',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingBottom: 22,
    maxHeight: '88%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#cfd7d3',
    marginTop: 10,
    marginBottom: 14,
  },
  sheetNote: { fontSize: 14, lineHeight: 21, color: muted },
  sheetContent: { gap: 16, paddingBottom: 4 },
});
