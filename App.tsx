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
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Chart, Icon, IconName, Mark, Orbit } from './src/Visuals';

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
  type Settings,
  type Wallet,
} from './src/Wallet';

type Tab = 'Home' | 'Trade' | 'Activity' | 'Admin';
let api = __DEV__ ? 'http://127.0.0.1:4100' : 'https://topup.crazysolve.com';
const ink = '#24222b',
  muted = '#716e79',
  purple = '#7952bd',
  lime = '#d9f88c';
const rateText = (r: number) =>
  (r < 0 ? '−' : '+') + (Math.abs(r) / 100).toFixed(2) + '%';
const day = (t: number) =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const titles = {
  deposit: 'bKash deposit',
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
async function request(
  route: string,
  body?: object,
  key = '',
): Promise<Wallet> {
  const options = {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-admin-pin': key },
    body: body ? JSON.stringify(body) : undefined,
  };
  let res;
  try {
    res = await fetch(api + route, options);
  } catch (e) {
    if (
      !__DEV__ ||
      Platform.OS !== 'android' ||
      body ||
      api.includes('10.0.2.2')
    ) {
      throw e;
    }
    const emulatorApi = 'http://10.0.2.2:4100';
    res = await fetch(emulatorApi + route, options);
    if (res.ok) api = emulatorApi;
  }
  const result = await res.json();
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
      style={s.primary}
    >
      <Text style={s.primaryText}>{busy ? 'Please wait…' : label}</Text>
    </Pressable>
  );
}
function Row({ e, currency }: { e: Entry; currency: Currency }) {
  const value =
    e.kind === 'withdraw' || e.kind === 'expense' ? -e.amount : e.amount;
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
        <Text style={s.small}>
          {day(e.time)} · {e.status}
        </Text>
        {!!e.note && <Text style={s.small}>{e.note}</Text>}
      </View>
      <Text style={[s.bold, value >= 0 && s.credit]}>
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
      <Text style={s.figure}>{pnl(total, currency)}</Text>
      <Text style={s.small}>Net profit / loss</Text>
      <Chart
        values={values}
        labels={[day(dates[0]), day(dates[Math.floor(days / 2)]), 'Today']}
      />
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
    <View style={s.filters}>
      {currencies.map(code => (
        <Pressable
          key={code}
          accessibilityRole="button"
          accessibilityState={{ selected: value === code, disabled }}
          disabled={disabled}
          onPress={() => onChange(code)}
          style={[s.chip, value === code && s.activeChip]}
        >
          <Text style={s.bold}>{code}</Text>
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
function Dashboard() {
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
    [percent, setPercent] = useState(''),
    [filter, setFilter] = useState('All'),
    [hidden, hide] = useState(false),
    [error, setError] = useState('');
  const submission = useRef({ details: '', token: '' });
  const adminSubmission = useRef({ details: '', token: '' });
  const lock = useRef(false),
    epoch = useRef(0);
  const settings = wallet?.settings ?? defaultSettings;
  const currency = selection ?? settings.currency;
  const adminKey = admin ? key : '';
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
          request(`${route}?currency=${code}`, undefined, adminKey);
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
    [adminKey, currency, selection],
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
      let payload: { currency: Currency; requestId?: string } = {
        ...body,
        currency,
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
  function move(t: Tab) {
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
    <SafeAreaView style={s.app}>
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
      </View>
      <ScrollView
        key={tab}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => refresh()} />
        }
      >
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
          <ActivityIndicator color={purple} />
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
                      <Icon name="eye" size={17} color="#ded8ed" />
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
                      <Text style={[s.heroValue, { color: lime }]}>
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
                          style={[
                            s.quick,
                            {
                              backgroundColor: [
                                '#e5f4c6',
                                '#eae3f7',
                                '#f5e8dd',
                              ][i],
                            },
                          ]}
                        >
                          <Icon name={a} />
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
                </View>
              </>
            )}
            {tab === 'Trade' && (
              <>
                <View style={s.darkCard}>
                  <Text style={s.light}>Admin-set simulation rate</Text>
                  <Text style={s.balance}>{rateText(wallet.rate)}</Text>
                  <Text style={s.light}>
                    Each demo trade settles immediately at the displayed rate.
                  </Text>
                </View>
                <Performance wallet={wallet} currency={currency} tradesOnly />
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
              </>
            )}
            {tab === 'Activity' && (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.filters}
                >
                  {[
                    'All',
                    'Deposit',
                    'Trade',
                    'Withdraw',
                    'Income',
                    'Expense',
                    'Adjustment',
                  ].map(f => (
                    <Pressable
                      key={f}
                      onPress={() => setFilter(f)}
                      style={[s.chip, filter === f && s.activeChip]}
                    >
                      <Text style={s.bold}>{f}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <View style={s.list}>
                  {wallet.events
                    .filter(
                      e => filter === 'All' || e.kind === filter.toLowerCase(),
                    )
                    .map(e => (
                      <Row key={e.id} e={e} currency={currency} />
                    ))}
                  {!wallet.events.some(
                    e => filter === 'All' || e.kind === filter.toLowerCase(),
                  ) && <Text style={s.body}>No transactions yet.</Text>}
                </View>
              </>
            )}
            {tab === 'Admin' &&
              (!admin ? (
                <View style={s.card}>
                  <Icon name="admin" color={purple} size={30} />
                  <Text style={s.section}>Administrator access</Text>
                  <Text style={s.body}>
                    Use your admin key to manage accounting and app settings.
                  </Text>
                  <TextInput
                    accessibilityLabel="Admin key"
                    placeholder="Admin key"
                    secureTextEntry
                    autoCapitalize="none"
                    value={key}
                    onChangeText={setKey}
                    style={s.input}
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
                    key={currency}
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
      <View style={s.nav}>
        {(Object.keys(nav) as Tab[]).map(t => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => move(t)}
            style={s.navItem}
          >
            <View style={[s.navIcon, tab === t && s.activeChip]}>
              <Icon
                name={nav[t]}
                color={tab === t ? purple : muted}
                size={20}
              />
            </View>
            <Text style={[s.tiny, { color: tab === t ? purple : muted }]}>
              {t}
            </Text>
          </Pressable>
        ))}
      </View>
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
            <ScrollView keyboardShouldPersistTaps="handled">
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
                <View style={s.filters}>
                  {settings.presets[currency].map(n => (
                    <Pressable
                      key={n}
                      onPress={() => setAmount(inputAmount(n, currency))}
                      style={[
                        s.preset,
                        amount === inputAmount(n, currency) && s.activeChip,
                      ]}
                    >
                      <Text style={s.bold}>{money(n, currency)}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <>
                  <Text style={s.bold}>Amount in {currency}</Text>
                  <TextInput
                    accessibilityLabel={`Amount in ${currency}`}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    style={s.input}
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
  return (
    <SafeAreaProvider>
      <Dashboard />
    </SafeAreaProvider>
  );
}
const s = S.create({
  trade: { backgroundColor: '#ede7fa' },
  deposit: { backgroundColor: '#eaf3d9' },
  withdraw: { backgroundColor: '#f8e7df' },
  credit: { color: '#416832' },
  app: { flex: 1, backgroundColor: '#faf9f7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  brand: {
    flex: 1,
    marginRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  logo: {
    flexShrink: 1,
    color: ink,
    fontWeight: '900',
    fontSize: 30,
    letterSpacing: -1.8,
  },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 6,
    backgroundColor: '#efece5',
    borderRadius: 20,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#799354' },
  tiny: { color: ink, fontSize: 11, fontWeight: '600' },
  page: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 16 },
  title: { fontSize: 33, letterSpacing: -1.5, fontWeight: '700', color: ink },
  hero: {
    padding: 21,
    borderRadius: 23,
    backgroundColor: '#282530',
    overflow: 'hidden',
  },
  art: { position: 'absolute', top: -28, right: -39, opacity: 0.9 },
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  light: { color: '#d0cbd6', fontSize: 12, lineHeight: 18 },
  balance: {
    fontSize: 42,
    letterSpacing: -1.9,
    fontWeight: '700',
    color: '#faf9fa',
    marginTop: 6,
  },
  heroBottom: {
    marginTop: 19,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: '#514b5c',
    flexDirection: 'row',
    gap: 19,
    alignItems: 'center',
  },
  heroValue: { fontSize: 15, fontWeight: '700', color: 'white', marginTop: 2 },
  rule: { width: 1, height: 24, backgroundColor: '#514b5c' },
  actions: { flexDirection: 'row', gap: 9 },
  quick: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    gap: 6,
    borderRadius: 16,
  },
  bold: { color: ink, fontSize: 14, fontWeight: '600' },
  card: {
    backgroundColor: '#fff',
    borderColor: '#e5e2e8',
    borderWidth: 1,
    borderRadius: 20,
    padding: 17,
    gap: 8,
  },
  between: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 5,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#f2f0f4',
    padding: 3,
    borderRadius: 10,
  },
  range: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7 },
  selected: { backgroundColor: '#e1d6f6' },
  figure: {
    color: ink,
    fontSize: 28,
    letterSpacing: -1,
    fontWeight: '700',
    marginBottom: -6,
  },
  small: { color: muted, fontSize: 12 },
  section: { color: ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.6 },
  link: { color: purple, fontWeight: '600', fontSize: 13, paddingVertical: 5 },
  list: {
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e5e2e8',
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'center',
    paddingVertical: 11,
  },
  iconBox: {
    height: 38,
    width: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, gap: 3 },
  nav: {
    paddingVertical: 6,
    borderTopWidth: 1,
    borderColor: '#e6e2e8',
    backgroundColor: '#fff',
    flexDirection: 'row',
  },
  navItem: { alignItems: 'center', flex: 1, gap: 2 },
  navIcon: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 4 },
  activeChip: { backgroundColor: '#e5d9f7' },
  body: { fontSize: 14, lineHeight: 21, color: muted },
  primary: {
    paddingVertical: 15,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: ink,
    alignItems: 'center',
    marginTop: 9,
  },
  primaryText: { fontWeight: '700', fontSize: 15, color: 'white' },
  darkCard: { backgroundColor: ink, padding: 22, borderRadius: 20, gap: 5 },
  filters: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#eeecee',
  },
  input: {
    backgroundColor: '#f5f3f5',
    borderWidth: 1,
    borderColor: '#ddd8e3',
    borderRadius: 12,
    padding: 13,
    color: ink,
    fontSize: 17,
    marginVertical: 6,
  },
  error: { color: '#aa3742', fontSize: 13, lineHeight: 19 },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: '#1c192780',
  },
  sheet: {
    backgroundColor: '#faf9f7',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    maxHeight: '85%',
  },
  sheetNote: { fontSize: 14, lineHeight: 21, color: muted, marginVertical: 14 },
  preset: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#eeeaf0',
  },
});
