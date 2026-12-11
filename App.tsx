import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Image,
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
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import { minute, simulatedCandles, timeframes } from './src/Candles';
import { CandleChart, Chart, Icon, IconName } from './src/Visuals';
import { SignIn } from './src/SignIn';
import { DashboardOverview } from './src/DashboardOverview';
import { LearnScreen, learnCards } from './src/Learn';
import { ReferralCard } from './src/Referral';
import { LiveChat, LiveChatButton } from './src/LiveChat';
import { DepositPage } from './src/DepositPage';
import { clearSession, loadSession, saveSession } from './src/Session';
import {
  digits,
  languageNames,
  languages,
  LanguageProvider,
  loadLanguage,
  locale,
  t,
  translateError,
  useLanguage,
  type Key,
  type Language,
} from './src/i18n';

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
  type Trader,
  type ChatMessage,
  type Wallet,
} from './src/Wallet';

type FieldProps = TextInputProps & {
  label: string;
  icon?: IconName;
  hint?: string;
};
type Tab =
  | 'Wallet'
  | 'Home'
  | 'Trade'
  | 'Activity'
  | 'Profile'
  | 'Support'
  | 'Admin';
let api = __DEV__ ? 'http://127.0.0.1:4100' : 'https://topup.crazysolve.com';
const ink = '#10201b',
  muted = '#66736e',
  accent = '#0f6b4f',
  mint = '#a9ebc8',
  rose = '#ffb9b4',
  line = '#e6eae8';
const rateText = (r: number) =>
  digits((r < 0 ? '−' : '+') + (Math.abs(r) / 100).toFixed(2) + '%');
const day = (time: number) =>
  new Date(time).toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
  });
const clock = (time: number) =>
  new Date(time).toLocaleTimeString(locale(), {
    hour: '2-digit',
    minute: '2-digit',
  });
const title = (kind: Entry['kind']) => t(`entry.${kind}`);
const depositTitle = (currency: Currency) =>
  t(currency === 'BDT' ? 'entry.deposit' : 'entry.depositOther');
const newToken = () =>
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const nav: Record<Tab, IconName> = {
  Home: 'home',
  Wallet: 'wallet',
  Trade: 'trade',
  Activity: 'activity',
  Profile: 'user',
  Support: 'message',
  Admin: 'admin',
};
// Keeps the server's original message next to the translated one.
class ApiError extends Error {
  constructor(public original: string) {
    super(translateError(original));
  }
}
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
    if (e instanceof Error) e.message = translateError(e.message);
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
  // A proxy in front of the server (such as nginx) may answer with an HTML
  // page, for example "413 Request Entity Too Large"; never show that raw.
  const text = await res.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new ApiError(
      res.status === 413 ? 'Request too large' : 'Server error',
    );
  }
  if (res.status === 401 && token && token === sessionToken) onSessionExpired();
  if (!res.ok) throw new ApiError(result.error);
  return result;
}
function Button({
  label,
  onPress,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      accessibilityState={{ disabled: busy || disabled, busy }}
      style={({ pressed }) => [
        s.primary,
        pressed && s.pressed,
        (busy || disabled) && s.disabled,
      ]}
    >
      <Text style={s.primaryText}>{busy ? t('wait') : label}</Text>
    </Pressable>
  );
}
function Field({
  label,
  icon,
  hint,
  style,
  secureTextEntry,
  ...props
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={s.field}>
      <View style={s.between}>
        <Text style={s.fieldLabel}>{label}</Text>
        {hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
      </View>
      <View
        style={[
          s.inputBox,
          props.multiline && s.inputBoxMultiline,
          focused && s.inputFocused,
        ]}
      >
        {icon && (
          <View style={props.multiline ? s.fieldIconTop : s.fieldIcon}>
            <Icon name={icon} size={18} color={focused ? accent : muted} />
          </View>
        )}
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
            accessibilityLabel={
              shown ? t('a11y.hidePassword') : t('a11y.showPassword')
            }
            hitSlop={8}
            onPress={() => setShown(!shown)}
          >
            <Text style={s.link}>{shown ? t('hide') : t('show')}</Text>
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
const activityFilters = ['All', 'Deposit', 'Withdraw', 'Other'] as const;
type ActivityFilter = (typeof activityFilters)[number];
function dayLabel(time: number) {
  const date = new Date(time);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return t('today');
  now.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return t('yesterday');
  return date.toLocaleDateString(locale(), {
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
  const values = entries
    .filter(e => e.status === 'completed' || e.status === 'approved')
    .map(entryValue);
  const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
  const totals = [
    [t('activity.in'), sum(values.filter(v => v > 0)), 'deposit'],
    [t('activity.out'), -sum(values.filter(v => v < 0)), 'withdraw'],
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
              {t(`filter.${f}`)}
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
          <Empty text={t('activity.none')} />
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
  const name =
    e.kind === 'deposit'
      ? depositTitle(currency)
      : e.referral
      ? t('entry.referral')
      : title(e.kind);
  return (
    <View style={s.row}>
      <View style={[s.iconBox, icon !== 'activity' && s[icon]]}>
        <Icon name={icon} size={19} />
      </View>
      <View style={s.grow}>
        <Text style={s.bold}>
          {e.reverses
            ? t('entry.reversal', { title: name, id: e.reverses })
            : name}
        </Text>
        <View style={s.meta}>
          <Text style={s.small}>{showTime ? clock(e.time) : day(e.time)}</Text>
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
              {t(`status.${e.status}` as Key)}
            </Text>
          </View>
        </View>
        {showTime && e.kind === 'trade' && !e.reverses && e.stake > 0 && (
          <Text style={s.small}>
            {t('entry.stakeAt', {
              stake: money(e.stake, currency),
              rate: rateText(e.rate),
            })}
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
  const values = dates.map((start, i) => {
    total += trades
      .filter(e => e.time >= start && e.time < (dates[i + 1] ?? Infinity))
      .reduce((n, e) => n + (e.kind === 'expense' ? -e.amount : e.amount), 0);
    return total;
  });
  return (
    <View style={s.card}>
      <View style={s.between}>
        <Text style={s.bold}>
          {tradesOnly ? t('perf.trading') : t('perf.pnl')}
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
              <Text style={s.tiny}>{t('perf.days', { days: d })}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View>
        <Text style={[s.figure, total < 0 && s.debit]}>
          {pnl(total, currency)}
        </Text>
        <Text style={s.small}>{t('perf.caption', { days })}</Text>
      </View>
      <Chart
        values={values}
        labels={[day(dates[0]), day(dates[Math.floor(days / 2)]), t('today')]}
      />
    </View>
  );
}
function SimulatedMarket({ rate, title }: { rate: number; title?: string }) {
  const [step, setStep] = useState<number>(timeframes[0].step);
  const [now, setNow] = useState(Date.now);
  const [width, setWidth] = useState(0);
  const [selectedTime, setSelectedTime] = useState<number | null>(null);
  // The latest price moves every second.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  // The chart fades and slides in whenever the timeframe changes.
  const enter = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    enter.setValue(0);
    Animated.timing(enter, {
      toValue: 1,
      duration: 450,
      useNativeDriver: true,
    }).start();
  }, [enter, step]);
  const candles = simulatedCandles(now, step, 32, rate);
  // The price flashes green or red for a moment when it ticks up or down.
  const latest = candles[candles.length - 1].close;
  const previous = useRef(latest);
  const [tick, setTick] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    if (Math.abs(latest - previous.current) < 0.005) return;
    setTick(latest > previous.current ? 'up' : 'down');
    previous.current = latest;
    const timer = setTimeout(() => setTick(null), 600);
    return () => clearTimeout(timer);
  }, [latest]);
  const found = candles.findIndex(c => c.time === selectedTime);
  const shown = candles[found < 0 ? candles.length - 1 : found];
  const change = ((shown.close - shown.open) / shown.open) * 100;
  const high = Math.max(...candles.map(c => c.high));
  const low = Math.min(...candles.map(c => c.low));
  const time = (at: number) => (step >= 1440 * minute ? day(at) : clock(at));
  return (
    <View style={s.card}>
      <View style={s.between}>
        <Text style={s.bold}>{title?.trim() || t('market.title')}</Text>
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
        <Text style={s.simulatedText}>{t('market.simulated')}</Text>
      </View>
      <View>
        <Text
          style={[
            s.figure,
            found < 0 && tick === 'up' && s.credit,
            found < 0 && tick === 'down' && s.debit,
          ]}
        >
          {digits(shown.close.toFixed(2))}
        </Text>
        <Text style={[s.small, change < 0 ? s.debit : s.credit]}>
          {t('market.change', {
            change: (change < 0 ? '−' : '+') + Math.abs(change).toFixed(2),
          })}
        </Text>
      </View>
      <View style={s.candleArea}>
        <Pressable
          style={s.grow}
          accessibilityRole="image"
          accessibilityLabel={t('market.a11y', {
            low: low.toFixed(2),
            high: high.toFixed(2),
          })}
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
          <Animated.View
            pointerEvents="none"
            style={{
              opacity: enter,
              transform: [
                {
                  translateY: enter.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            }}
          >
            <CandleChart
              candles={candles}
              selected={found < 0 ? null : found}
            />
          </Animated.View>
        </Pressable>
        <View style={s.axis}>
          {[high, (high + low) / 2, low].map((price, i) => (
            <Text key={i} style={s.axisText}>
              {digits(price.toFixed(2))}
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
            <Text style={s.axisText}>{t(`market.${part}`)}</Text>
            <Text style={s.amount}>{digits(shown[part].toFixed(2))}</Text>
          </View>
        ))}
      </View>
      <Text style={s.small}>{t('market.disclaimer')}</Text>
    </View>
  );
}
function LanguageChoices({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useLanguage();
  return (
    <View
      accessibilityRole="radiogroup"
      style={[s.segmentWide, compact && s.languageCompact]}
    >
      {languages.map(code => (
        <Pressable
          key={code}
          accessibilityRole="radio"
          accessibilityState={{ checked: language === code }}
          onPress={() => setLanguage(code)}
          style={[s.segmentItem, language === code && s.segmentActive]}
        >
          <Text
            style={[s.segmentText, language === code && s.segmentTextActive]}
          >
            {languageNames[code]}
          </Text>
        </Pressable>
      ))}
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

const mediaUri = (url?: string) =>
  url?.startsWith('/media/') ? api + url : url;

// Opens the gallery and returns the chosen photo as base64, or nothing.
async function choosePhoto() {
  const result = await launchImageLibrary({
    mediaType: 'photo',
    // Photos show at most about 100 px wide, so 512 px keeps uploads small
    // (well under the 1 MB request limit of a typical proxy).
    maxWidth: 512,
    maxHeight: 512,
    quality: 0.7,
    includeBase64: true,
    selectionLimit: 1,
  });
  if (result.didCancel) return undefined;
  const asset = result.assets?.[0];
  if (result.errorCode || !asset?.base64) {
    Alert.alert(t('profile.photoFailed'), t('profile.photoFailedBody'));
    return undefined;
  }
  // About 700 KB of photo; anything bigger would be refused anyway.
  if (asset.base64.length > 950000) {
    Alert.alert(t('profile.photoFailed'), translateError('Request too large'));
    return undefined;
  }
  return asset.base64;
}

function TraderEditor({
  trader,
  busy,
  mutate,
}: {
  trader: Trader;
  busy: boolean;
  mutate: AdminMutation;
}) {
  const [draft, setDraft] = useState<Trader | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [failed, setFailed] = useState('');
  const current = draft ?? trader;
  const photo = mediaUri(current.photo);
  const labels = {
    name: t('admin.traderName'),
    title: t('admin.traderTitle'),
    market: t('admin.traderMarket'),
  };

  async function uploadPhoto() {
    if (busy) return;
    const image = await choosePhoto();
    if (!image) return;
    mutate('/admin/trader/upload', { image }, next => {
      const uploaded = next.trader?.photo ?? '';
      // Keep any unsaved text edits, but show the new photo.
      setDraft(d => d && { ...d, photo: uploaded });
      setShowLink(false);
      Alert.alert(t('admin.traderPhotoUpdated'));
    });
  }

  return (
    <View style={s.card}>
      <Text style={s.section}>{t('admin.trader')}</Text>
      <View style={s.profileHead}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.changePhoto')}
          disabled={busy}
          onPress={uploadPhoto}
          style={({ pressed }) => [s.avatarWrap, pressed && s.pressed]}
        >
          {photo && failed !== photo ? (
            <Image
              source={{ uri: photo }}
              style={s.avatar}
              onError={() => setFailed(photo)}
            />
          ) : (
            <View style={[s.avatar, s.avatarEmpty]}>
              <Icon name="user" color="#6b7c76" size={40} />
            </View>
          )}
          <View style={s.cameraBadge}>
            <Icon name="camera" color="#fff" size={16} />
          </View>
        </Pressable>
        <View style={s.photoActions}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={uploadPhoto}
          >
            <Text style={s.link}>
              {current.photo ? t('profile.change') : t('profile.upload')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => setShowLink(!showLink)}
          >
            <Text style={s.link}>
              {showLink ? t('profile.hideLink') : t('profile.useLink')}
            </Text>
          </Pressable>
        </View>
      </View>
      {(Object.keys(labels) as (keyof typeof labels)[]).map(field => (
        <Field
          key={field}
          label={labels[field]}
          value={current[field]}
          editable={!busy}
          maxLength={80}
          onChangeText={value => setDraft({ ...current, [field]: value })}
        />
      ))}
      {showLink && (
        <Field
          label={t('admin.traderPhoto')}
          value={current.photo}
          editable={!busy}
          maxLength={2048}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://…"
          onChangeText={value => setDraft({ ...current, photo: value })}
        />
      )}
      <Button
        label={t('admin.saveTrader')}
        busy={busy}
        onPress={() =>
          mutate('/admin/trader', { trader: current }, () => setDraft(null))
        }
      />
    </View>
  );
}

function ProfileEditor({
  wallet,
  busy,
  mutate,
  error,
}: {
  wallet: Wallet;
  busy: boolean;
  mutate: AdminMutation;
  error: React.ReactNode;
}) {
  const [draft, setDraft] = useState<{ name: string; phone: string } | null>(
    null,
  );
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [failed, setFailed] = useState('');
  const details = draft ?? {
    name: wallet.name ?? '',
    phone: wallet.phone ?? '',
  };
  const photo = mediaUri(wallet.photo);
  const initials = (wallet.name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(word => Array.from(word)[0] ?? '')
    .join('');

  async function pickPhoto() {
    if (busy) return;
    const image = await choosePhoto();
    if (!image) return;
    mutate('/profile/upload', { image }, () =>
      Alert.alert(t('profile.photoUpdated')),
    );
  }

  return (
    <>
      {error}
      <View style={[s.card, s.profileHead]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.changePhoto')}
          disabled={busy}
          onPress={pickPhoto}
          style={({ pressed }) => [s.avatarWrap, pressed && s.pressed]}
        >
          {photo && failed !== photo ? (
            <Image
              source={{ uri: photo }}
              style={s.avatar}
              onError={() => setFailed(photo)}
            />
          ) : (
            <View style={[s.avatar, s.avatarEmpty]}>
              <Text style={s.avatarText}>{initials || '—'}</Text>
            </View>
          )}
          <View style={s.cameraBadge}>
            <Icon name="camera" color="#fff" size={16} />
          </View>
        </Pressable>
        <Text style={s.section}>{wallet.name || t('profile.fallback')}</Text>
        {!!wallet.email && <Text style={s.body}>{wallet.email}</Text>}
        <View style={s.photoActions}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={pickPhoto}
          >
            <Text style={s.link}>
              {wallet.photo ? t('profile.change') : t('profile.upload')}
            </Text>
          </Pressable>
          {!!wallet.photo && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                Alert.alert(t('profile.removeAsk'), undefined, [
                  { text: t('cancel'), style: 'cancel' },
                  {
                    text: t('profile.remove'),
                    style: 'destructive',
                    onPress: () => mutate('/profile/photo', { photo: '' }),
                  },
                ])
              }
            >
              <Text style={[s.link, s.dangerLink]}>{t('profile.remove')}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => setShowLink(!showLink)}
          >
            <Text style={s.link}>
              {showLink ? t('profile.hideLink') : t('profile.useLink')}
            </Text>
          </Pressable>
        </View>
        {showLink && (
          <View style={s.fullWidth}>
            <Field
              label={t('profile.link')}
              value={
                linkDraft ??
                (wallet.photo?.startsWith('https://') ? wallet.photo : '')
              }
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={2048}
              editable={!busy}
              placeholder="https://…"
              onChangeText={setLinkDraft}
            />
            <Button
              label={t('profile.saveLink')}
              busy={busy}
              onPress={() =>
                mutate('/profile/photo', { photo: linkDraft ?? '' }, () => {
                  setLinkDraft(null);
                  setShowLink(false);
                  Alert.alert(t('profile.photoSaved'));
                })
              }
            />
          </View>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.section}>{t('profile.details')}</Text>
        <Field
          label={t('field.fullName')}
          value={details.name}
          maxLength={80}
          editable={!busy}
          autoComplete="name"
          onChangeText={name => setDraft({ ...details, name })}
        />
        <Field
          label={t('field.phone')}
          value={details.phone}
          maxLength={20}
          editable={!busy}
          keyboardType="phone-pad"
          autoComplete="tel"
          onChangeText={phone => setDraft({ ...details, phone })}
        />
        <Field
          label={t('field.email')}
          value={wallet.email ?? ''}
          editable={false}
          style={s.readonly}
        />
        <Text style={s.small}>{t('profile.emailLocked')}</Text>
        <Button
          label={t('profile.save')}
          busy={busy}
          onPress={() =>
            mutate('/profile', details, () => {
              setDraft(null);
              Alert.alert(t('profile.updated'));
            })
          }
        />
      </View>

      <View style={s.card}>
        <Text style={s.section}>{t('profile.language')}</Text>
        <LanguageChoices />
      </View>
    </>
  );
}

const featureNames: Key[] = [
  'admin.deposits',
  'admin.withdrawals',
  'admin.trading',
];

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
  // The trader card's win rate and trades as typed; empty is automatic.
  const [stats, setStats] = useState<{ winRate?: string; trades?: string }>({});
  const statText = (key: 'winRate' | 'trades') =>
    stats[key] ?? String(current.traderStats?.[key] ?? '');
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
          amounts[code].length < 1 ||
          amounts[code].length > 8 ||
          new Set(amounts[code]).size !== amounts[code].length ||
          amounts[code].some(
            value => !Number.isSafeInteger(value) || value <= 0,
          ),
      )
    ) {
      setValidation(t('admin.presetsInvalid'));
      return;
    }
    const whole = (text: string, max: number) =>
      !text.trim()
        ? null
        : /^\d+$/.test(text.trim()) && Number(text) <= max
        ? Number(text)
        : NaN;
    const traderStats = {
      winRate: whole(statText('winRate'), 100),
      trades: whole(statText('trades'), 1000000),
    };
    if (Number.isNaN(traderStats.winRate) || Number.isNaN(traderStats.trades)) {
      setValidation(t('admin.statsInvalid'));
      return;
    }
    setValidation('');
    mutate(
      '/admin/settings',
      {
        settings: { ...current, presets: amounts, traderStats },
        previousSettings: base ?? settings,
      },
      reset,
    );
  }
  const [validation, setValidation] = useState('');
  function reset() {
    setDraft(null);
    setPresets({});
    setStats({});
    setBase(null);
    setValidation('');
  }
  return (
    <View style={s.card}>
      <Text style={s.section}>{t('admin.settings')}</Text>
      <Text style={s.bold}>{t('admin.appName')}</Text>
      <TextInput
        accessibilityLabel={t('admin.appName')}
        value={current.name}
        maxLength={40}
        editable={!busy}
        onChangeText={name => update({ name })}
        style={s.input}
      />
      <Text style={s.bold}>{t('admin.defaultCurrency')}</Text>
      <CurrencyChoices
        value={current.currency}
        onChange={currency => update({ currency })}
        disabled={busy}
      />
      {actions.map((action, index) => (
        <View style={s.between} key={action}>
          <Text style={s.bold}>{t(featureNames[index])}</Text>
          <Switch
            accessibilityLabel={t('admin.enable', {
              feature: t(featureNames[index]),
            })}
            value={current.features[action]}
            disabled={busy}
            onValueChange={value =>
              update({ features: { ...current.features, [action]: value } })
            }
          />
        </View>
      ))}
      {(['deposit', 'withdraw'] as const).map(kind => (
        <Field
          key={kind}
          label={t(`admin.instructions.${kind}`)}
          value={current.instructions?.[kind] ?? ''}
          maxLength={1000}
          multiline
          style={s.multiline}
          editable={!busy}
          onChangeText={value =>
            update({
              instructions: {
                deposit: current.instructions?.deposit ?? '',
                withdraw: current.instructions?.withdraw ?? '',
                [kind]: value,
              },
            })
          }
        />
      ))}
      <View style={s.between}>
        <Text style={s.bold}>{t('admin.traderVisible')}</Text>
        <Switch
          accessibilityLabel={t('admin.traderVisible')}
          value={current.traderVisible !== false}
          disabled={busy}
          onValueChange={traderVisible => update({ traderVisible })}
        />
      </View>
      <View style={s.between}>
        <Text style={s.bold}>{t('admin.traderStatsVisible')}</Text>
        <Switch
          accessibilityLabel={t('admin.traderStatsVisible')}
          value={current.traderStatsVisible !== false}
          disabled={busy}
          onValueChange={traderStatsVisible => update({ traderStatsVisible })}
        />
      </View>
      <Text style={s.small}>{t('admin.statsNote')}</Text>
      {(['winRate', 'trades'] as const).map(key => (
        <View key={key}>
          <Text style={s.small}>
            {t(key === 'winRate' ? 'admin.statsWinRate' : 'admin.statsTrades')}
          </Text>
          <TextInput
            accessibilityLabel={t(
              key === 'winRate' ? 'admin.statsWinRate' : 'admin.statsTrades',
            )}
            value={statText(key)}
            onChangeText={value => {
              beginEdit();
              setStats({ ...stats, [key]: value });
            }}
            placeholder={t('admin.statsAuto')}
            keyboardType="number-pad"
            editable={!busy}
            style={s.input}
          />
        </View>
      ))}
      <Text style={s.bold}>{t('admin.presets')}</Text>
      <Text style={s.small}>{t('admin.presetsNote')}</Text>
      {currencies.map(code => (
        <View key={code}>
          <Text style={s.small}>{code}</Text>
          <TextInput
            accessibilityLabel={t('admin.presetsA11y', { currency: code })}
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
      <Button label={t('admin.saveSettings')} onPress={save} busy={busy} />
      {!!base && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={reset}>
          <Text style={s.link}>{t('admin.discard')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const fxCodes = ['BDT', 'INR'] as const;
const fxText = (value: number) =>
  String(value / 10000)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');

function AdminExchange({
  fx,
  busy,
  mutate,
}: {
  fx?: Record<Currency, number>;
  busy: boolean;
  mutate: AdminMutation;
}) {
  const [draft, setDraft] = useState<Partial<Record<Currency, string>>>({});
  const [validation, setValidation] = useState('');
  const shown = (code: Currency) =>
    draft[code] ?? (fx?.[code] ? fxText(fx[code]) : '');
  function save() {
    const values: Partial<Record<Currency, number>> = {};
    for (const code of fxCodes) {
      const text = shown(code).trim().replace(',', '.');
      if (!/^\d+(\.\d{1,4})?$/.test(text) || Number(text) <= 0)
        return setValidation(t('admin.fxInvalid'));
      values[code] = Math.round(Number(text) * 10000);
    }
    setValidation('');
    mutate('/admin/fx', { fx: values }, () => {
      setDraft({});
      Alert.alert(t('admin.fxSaved'));
    });
  }
  return (
    <View style={s.card}>
      <Text style={s.section}>{t('admin.fx')}</Text>
      <Text style={s.small}>{t('admin.fxNote')}</Text>
      {fxCodes.map(code => (
        <View key={code}>
          <Text style={s.bold}>{`1 USDT = … ${code}`}</Text>
          <TextInput
            accessibilityLabel={t('admin.fxA11y', { currency: code })}
            value={shown(code)}
            keyboardType="decimal-pad"
            editable={!busy}
            onChangeText={value => setDraft({ ...draft, [code]: value })}
            style={s.input}
          />
        </View>
      ))}
      {!!validation && (
        <Text accessibilityRole="alert" style={s.error}>
          {validation}
        </Text>
      )}
      <Button label={t('admin.saveFx')} onPress={save} busy={busy} />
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
    [t('admin.sumDeposits'), wallet.deposit],
    [t('admin.sumTrading'), wallet.profit],
    [t('admin.sumIncome'), wallet.income ?? 0],
    [t('admin.sumExpenses'), wallet.expense ?? 0],
    [t('admin.sumNet'), wallet.netProfit ?? wallet.profit],
    [t('admin.sumAdjust'), wallet.adjustment ?? 0],
    [t('admin.sumWithdrawn'), wallet.withdrawn ?? 0],
    [t('admin.sumReserved'), wallet.reserved ?? 0],
    [t('admin.sumBalance'), wallet.balance],
  ] as const;
  function addEntry() {
    const value = parseAmount(amount, currency);
    if (
      !Number.isSafeInteger(value) ||
      (value <= 0 && !(kind === 'adjustment' && value < 0)) ||
      !note.trim()
    ) {
      setValidation(t('admin.entryInvalid'));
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
        <Text style={s.section}>{t('admin.accounting', { currency })}</Text>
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
        <Text style={s.section}>{t('admin.record')}</Text>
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
                {t(
                  (
                    [
                      'admin.kindDeposit',
                      'admin.kindIncome',
                      'admin.kindExpense',
                      'admin.kindAdjustment',
                    ] as const
                  )[index],
                )}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          accessibilityLabel={t('admin.amountA11y', { currency })}
          placeholder={t('sheet.amountIn', { currency })}
          value={amount}
          editable={!busy}
          onChangeText={setAmount}
          style={s.input}
        />
        <TextInput
          accessibilityLabel={t('admin.reasonA11y')}
          placeholder={t('admin.reason')}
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
        <Button
          label={t('admin.recordButton')}
          onPress={addEntry}
          busy={busy}
        />
      </View>
      <View style={s.card}>
        <Text style={s.section}>{t('admin.ledger')}</Text>
        {!wallet.events.length && (
          <Text style={s.body}>{t('activity.none')}</Text>
        )}
        {wallet.events.map(entry => (
          <View key={entry.id}>
            <Text style={s.small}>
              {t('admin.transaction', { id: entry.id })}
            </Text>
            <Row e={entry} currency={currency} />
            {reversed.has(entry.id) && (
              <Text style={s.small}>{t('admin.reversed')}</Text>
            )}
            {!entry.reverses &&
              !reversed.has(entry.id) &&
              ['completed', 'approved'].includes(entry.status) &&
              (reverseId === entry.id ? (
                <>
                  <TextInput
                    accessibilityLabel={t('admin.reversalA11y')}
                    placeholder={t('admin.reversalReason')}
                    value={reverseNote}
                    editable={!busy}
                    onChangeText={setReverseNote}
                    maxLength={200}
                    style={s.input}
                  />
                  {error}
                  <Button
                    label={t('admin.confirmReversal')}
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
                    <Text style={s.link}>{t('admin.cancelReversal')}</Text>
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
                  <Text style={s.link}>
                    {t('admin.reverse', { id: entry.id })}
                  </Text>
                </Pressable>
              ))}
          </View>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.section}>{t('admin.audit')}</Text>
        {!wallet.audit?.length && (
          <Text style={s.body}>{t('admin.noAudit')}</Text>
        )}
        {wallet.audit?.map(entry => (
          <View key={entry.id}>
            <Text style={s.bold}>{entry.action}</Text>
            <Text style={s.small}>
              {new Date(entry.time).toLocaleString(locale())} · {entry.currency}{' '}
              · {t('admin.administrator')}
            </Text>
            <Text style={s.body}>{entry.detail}</Text>
          </View>
        ))}
      </View>
    </>
  );
}
function Dashboard({ onSignOut }: { onSignOut: () => void }) {
  useLanguage();
  const insets = useSafeAreaInsets();
  const [panel, setPanel] = useState<
    'menu' | 'learn' | 'currency' | 'notifications' | 'refer' | null
  >(null);
  const screenName = (name: Tab) => t(`tab.${name}`);
  const [chatOpen, setChatOpen] = useState(false);
  const loadChat = useCallback(
    (route: string, body?: object) =>
      request<{ messages: ChatMessage[] }>(route, body),
    [],
  );
  const [selection, selectCurrency] = useState<Currency | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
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
    [applyRate, setApplyRate] = useState(true),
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
          // Admin responses describe the selected user, not the signed-in one.
          if (!adminKey) setIsAdmin(w.isAdmin === true);
        }
      } catch (e) {
        if (n !== epoch.current) return;
        if (
          adminKey &&
          e instanceof ApiError &&
          e.original === 'Incorrect admin key'
        ) {
          setAdmin(false);
          setWallet(null);
          setKey('');
          setError(t('admin.expired'));
        } else if (showSpinner) {
          setProblem(t('serverDown'));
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
      if (!privileged) setIsAdmin(w.isAdmin === true);
      if (privileged) adminSubmission.current.details = '';
      success(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('tryAgain'));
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
  function openSupport() {
    if (lock.current) return;
    setPanel(null);
    setChatOpen(true);
  }
  function closeChat() {
    setChatOpen(false);
    refresh(false);
  }
  function submit() {
    if (!action || !wallet || actionCurrency.current !== currency) return;
    const p = parseAmount(amount, currency);
    if (!Number.isSafeInteger(p) || p <= 0) {
      setError(t('sheet.invalid', { currency }));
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
          t(
            action === 'withdraw'
              ? 'alert.withdrawTitle'
              : action === 'deposit'
              ? 'alert.depositTitle'
              : 'alert.tradeTitle',
          ),
          t(
            action === 'withdraw'
              ? 'alert.withdrawBody'
              : action === 'deposit'
              ? 'alert.depositBody'
              : 'alert.updatedBody',
          ),
        );
      },
    );
  }
  function submitDeposit(p: number, orderId: string) {
    if (action !== 'deposit' || !wallet || actionCurrency.current !== currency)
      return;
    const details = JSON.stringify(['deposit', currency, p, orderId]);
    if (submission.current.details !== details) {
      submission.current = { details, token: newToken() };
    }
    mutate(
      '/deposit',
      { amount: p, orderId, requestId: submission.current.token },
      () => {
        setAction(null);
        Alert.alert(t('alert.depositTitle'), t('alert.depositBody'));
      },
    );
  }
  function submitWithdraw(
    p: number,
    _orderId: string,
    payTo?: { method: string; account: string },
  ) {
    if (action !== 'withdraw' || !wallet || actionCurrency.current !== currency)
      return;
    const details = JSON.stringify([
      'withdraw',
      currency,
      p,
      wallet.rate,
      payTo?.method,
      payTo?.account,
    ]);
    if (submission.current.details !== details) {
      submission.current = { details, token: newToken() };
    }
    mutate(
      '/withdraw',
      {
        amount: p,
        rate: wallet.rate,
        method: payTo?.method,
        account: payTo?.account,
        requestId: submission.current.token,
      },
      () => {
        setAction(null);
        Alert.alert(t('alert.withdrawTitle'), t('alert.withdrawBody'));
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
  function move(next: Tab) {
    if (lock.current) return;
    // Support opens the live chat instead of a page.
    if (next === 'Support') return openSupport();
    if (admin && (next === 'Admin') !== (tab === 'Admin')) {
      epoch.current++;
      setWallet(null);
    }
    setTab(next);
    setError('');
  }
  // Leave the Admin tab and lock the console if admin access is removed.
  useEffect(() => {
    if (isAdmin) return;
    if (tab === 'Admin') {
      epoch.current++;
      setWallet(null);
      setTab('Home');
    }
    setAdmin(false);
    setKey('');
  }, [isAdmin, tab]);
  const tabs = (Object.keys(nav) as Tab[]).filter(
    item => item !== 'Admin' || isAdmin,
  );
  const pending =
    wallet?.events.filter(
      e =>
        (e.kind === 'withdraw' || e.kind === 'deposit') &&
        e.status === 'pending',
    ) || [];
  const err = error ? (
    <Text accessibilityRole="alert" style={s.error}>
      {error}
    </Text>
  ) : null;
  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[s.app, s.dashboard]}
    >
      <StatusBar barStyle="dark-content" />
      <View style={s.topbar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.openMenu')}
          onPress={() => setPanel('menu')}
          style={s.menuButton}
        >
          <Icon name="menu" color="#17354d" size={21} />
        </Pressable>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.screenName}>
          {screenName(tab)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.selectCurrency')}
          onPress={() => setPanel('currency')}
          disabled={busy}
          style={s.currencyButton}
        >
          <Text style={s.currencyText}>{currency} ⌄</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.notifications')}
          onPress={() => setPanel('notifications')}
          style={s.bell}
        >
          <Icon name="bell" color="#17354d" size={22} />
          {!!wallet?.events.length &&
            (wallet.currency ?? 'BDT') === currency && (
              <View style={s.noticeDot} />
            )}
        </Pressable>
      </View>
      <ScrollView
        key={tab}
        contentContainerStyle={[s.page, tab === 'Home' && s.homePage]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => refresh()} />
        }
      >
        {problem ? (
          <View style={s.card}>
            <Text style={s.body}>{problem}</Text>
            <Button label={t('retry')} onPress={() => refresh()} />
          </View>
        ) : null}
        {(!wallet || (wallet.currency ?? 'BDT') !== currency) && !problem ? (
          <ActivityIndicator color={accent} />
        ) : null}
        {wallet && (wallet.currency ?? 'BDT') === currency && (
          <>
            {tab === 'Home' && (
              <DashboardOverview
                wallet={wallet}
                currency={currency}
                hidden={hidden}
                toggle={() => hide(!hidden)}
                apiBase={api}
                onTrade={() => move('Trade')}
                onProfile={() => move('Profile')}
              />
            )}
            {tab === 'Wallet' && (
              <>
                <View style={s.card}>
                  <Text style={s.section}>{t('wallet.available')}</Text>
                  <Text style={s.figure}>
                    {money(wallet.balance, currency)}
                  </Text>
                  {!!wallet.reserved && (
                    <Text style={s.small}>
                      {t('wallet.pendingWithdrawal', {
                        amount: money(wallet.reserved, currency),
                      })}
                    </Text>
                  )}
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
                            {t(`action.${actions[i]}`)}
                          </Text>
                        </Pressable>
                      ),
                  )}
                </View>
                <Performance wallet={wallet} currency={currency} />
                <View style={s.between}>
                  <Text style={s.section}>{t('wallet.recent')}</Text>
                  <Pressable onPress={() => move('Activity')}>
                    <Text style={s.link}>{t('wallet.viewAll')}</Text>
                  </Pressable>
                </View>
                <View style={s.list}>
                  {wallet.events.slice(0, 3).map(e => (
                    <Row key={e.id} e={e} currency={currency} />
                  ))}
                  {!wallet.events.length && (
                    <Empty text={t('wallet.noActivity')} />
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => move('Profile')}
                  style={({ pressed }) => [
                    s.card,
                    s.profileLink,
                    pressed && s.pressed,
                  ]}
                >
                  <Icon name="user" color={accent} size={22} />
                  <Text style={[s.bold, s.grow]}>
                    {t('wallet.manageProfile')}
                  </Text>
                  <Icon name="chevron" color={muted} size={18} />
                </Pressable>
              </>
            )}
            {tab === 'Profile' && (
              <ProfileEditor
                wallet={wallet}
                busy={busy}
                mutate={mutate}
                error={err}
              />
            )}
            {tab === 'Trade' && (
              <>
                <SimulatedMarket
                  rate={wallet.rate}
                  title={wallet.settings?.chartTitle}
                />
                <Performance wallet={wallet} currency={currency} tradesOnly />
              </>
            )}
            {tab === 'Activity' && (
              <Activity wallet={wallet} currency={currency} />
            )}
            {tab === 'Admin' &&
              isAdmin &&
              (!admin ? (
                <View style={s.card}>
                  <Icon name="admin" color={accent} size={30} />
                  <Text style={s.section}>{t('admin.access')}</Text>
                  <Text style={s.body}>{t('admin.accessNote')}</Text>
                  <Field
                    label={t('admin.key')}
                    placeholder={t('admin.keyHint')}
                    secureTextEntry
                    autoCapitalize="none"
                    value={key}
                    onChangeText={setKey}
                  />
                  {err}
                  <Button
                    label={t('admin.unlock')}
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
                    <Text style={s.section}>{t('admin.userWallet')}</Text>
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
                              // Names can repeat, so show the account ID too.
                              (u.id ? ` #${digits(u.id)}` : '') +
                              (u.pending
                                ? ' · ' +
                                  t('admin.pending', { count: u.pending })
                                : '')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {wallet.users
                      ?.filter(u => u.id === userId && (u.email || u.phone))
                      .map(u => (
                        <Text key={u.id} selectable style={s.body}>
                          {[u.name, u.email, u.phone]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      ))}
                    <Text style={s.small}>{t('admin.pendingNote')}</Text>
                  </View>
                  {wallet.trader && (
                    <TraderEditor
                      key={currency}
                      trader={wallet.trader}
                      busy={busy}
                      mutate={mutate}
                    />
                  )}
                  <AdminSettings
                    settings={settings}
                    busy={busy}
                    mutate={mutate}
                  />
                  <AdminExchange fx={wallet.fx} busy={busy} mutate={mutate} />
                  <View style={s.card}>
                    <View style={s.between}>
                      <Text style={s.section}>{t('admin.tradeReturn')}</Text>
                      <Pressable
                        onPress={() => {
                          if (lock.current) return;
                          epoch.current++;
                          setWallet(null);
                          setAdmin(false);
                          setKey('');
                        }}
                      >
                        <Text style={s.link}>{t('admin.lock')}</Text>
                      </Pressable>
                    </View>
                    <Text style={s.body}>
                      {t('admin.rateNote', { rate: rateText(wallet.rate) })}
                    </Text>
                    <TextInput
                      accessibilityLabel={t('admin.rateA11y')}
                      style={s.input}
                      value={percent}
                      onChangeText={setPercent}
                      editable={!busy && !wallet.rateChangedToday}
                      placeholder={t('admin.rateHint')}
                    />
                    <View style={s.between}>
                      <Text style={s.bold}>{t('admin.applyNow')}</Text>
                      <Switch
                        accessibilityLabel={t('admin.applyNow')}
                        value={applyRate}
                        disabled={busy || wallet.rateChangedToday}
                        onValueChange={setApplyRate}
                      />
                    </View>
                    {wallet.rateChangedToday && (
                      <Text style={s.small}>{t('admin.rateLocked')}</Text>
                    )}
                    <Button
                      label={t('admin.saveRate')}
                      busy={busy}
                      disabled={wallet.rateChangedToday}
                      onPress={() => {
                        if (!/^[+-]?\d+(\.\d{1,2})?$/.test(percent.trim()))
                          return setError(t('admin.rateInvalid'));
                        mutate(
                          '/admin/rate',
                          {
                            rate: Math.round(Number(percent) * 100),
                            apply: applyRate,
                          },
                          next =>
                            Alert.alert(
                              t('admin.rateSaved'),
                              next.autoTrade
                                ? t('admin.autoDone', {
                                    count: next.autoTrade.users,
                                    total: pnl(next.autoTrade.total, 'BDT'),
                                  })
                                : undefined,
                            ),
                        );
                      }}
                    />
                    <Text style={s.body}>
                      {t('admin.autoNote', { rate: rateText(wallet.rate) })}
                    </Text>
                    <Button
                      label={t('admin.autoRun')}
                      busy={busy}
                      onPress={() =>
                        Alert.alert(
                          t('admin.autoRun'),
                          t('admin.autoConfirm', {
                            rate: rateText(wallet.rate),
                          }),
                          [
                            { text: t('cancel'), style: 'cancel' },
                            {
                              text: t('admin.autoRun'),
                              onPress: () =>
                                mutate('/admin/autotrade', {}, next =>
                                  Alert.alert(
                                    t('admin.autoDone', {
                                      count: next.autoTrade?.users ?? 0,
                                      total: pnl(
                                        next.autoTrade?.total ?? 0,
                                        'BDT',
                                      ),
                                    }),
                                  ),
                                ),
                            },
                          ],
                        )
                      }
                    />
                    {err}
                  </View>
                  <Text style={s.section}>
                    {t('admin.requests', { count: pending.length })}
                  </Text>
                  {pending.length === 0 ? (
                    <Text style={s.body}>{t('admin.noRequests')}</Text>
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
                                {status === 'approved'
                                  ? t('admin.approve')
                                  : t('admin.decline')}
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
      <LiveChatButton
        unread={tab === 'Admin' ? 0 : wallet?.chatUnread ?? 0}
        onPress={openSupport}
        right={insets.right + 20}
        bottom={insets.bottom + 16}
      />
      <Modal
        visible={panel !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPanel(null)}
      >
        {panel === 'learn' ? (
          <LearnScreen
            learn={wallet?.learn}
            mediaUrl={path => (path.startsWith('/media/') ? api + path : path)}
            onClose={() => setPanel(null)}
          />
        ) : (
          <SafeAreaView style={s.menuOverlay}>
            <Pressable
              style={S.absoluteFill}
              accessibilityRole="button"
              accessibilityLabel={t('a11y.closePanel')}
              onPress={() => setPanel(null)}
            />
            <View style={panel === 'menu' ? s.drawer : s.popover}>
              <View style={s.between}>
                <Text style={s.section}>
                  {panel === 'menu'
                    ? settings.name
                    : panel === 'currency'
                    ? t('panel.currency')
                    : panel === 'refer'
                    ? t('refer.title')
                    : t('panel.notifications')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y.close')}
                  style={s.dismiss}
                  onPress={() => setPanel(null)}
                >
                  <Icon name="close" size={18} />
                </Pressable>
              </View>
              {panel === 'menu' && (
                <>
                  {tabs.map(item => (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      accessibilityState={{ selected: item === tab }}
                      onPress={() => {
                        move(item);
                        setPanel(null);
                      }}
                      style={[s.drawerItem, item === tab && s.currentItem]}
                    >
                      <Icon name={nav[item]} color="#216571" />
                      <Text style={s.bold}>{screenName(item)}</Text>
                    </Pressable>
                  ))}
                  {learnCards(wallet?.learn).length > 0 && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPanel('learn')}
                      style={s.drawerItem}
                    >
                      <Icon name="book" color="#216571" />
                      <Text style={s.bold}>
                        {wallet?.learn?.heading || t('menu.learn')}
                      </Text>
                    </Pressable>
                  )}
                  {!!wallet?.referral && !!wallet.referCode && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPanel('refer')}
                      style={s.drawerItem}
                    >
                      <Icon name="gift" color="#216571" />
                      <Text style={[s.bold, s.referLabel]}>
                        {t('refer.title')}
                      </Text>
                      <View style={s.referCount}>
                        <Text style={s.referCountText}>
                          {digits(String(wallet.referral.invited))}
                        </Text>
                      </View>
                    </Pressable>
                  )}
                  <View style={s.drawerLanguage}>
                    <View style={s.languageTitle}>
                      <Icon name="globe" color="#216571" />
                      <Text style={s.bold}>{t('menu.language')}</Text>
                    </View>
                    <LanguageChoices />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setPanel(null);
                      onSignOut();
                    }}
                    style={s.drawerItem}
                  >
                    <Text style={s.link}>{t('menu.signOut')}</Text>
                  </Pressable>
                </>
              )}
              {panel === 'refer' && (
                <ScrollView>
                  <ReferralCard
                    referral={wallet?.referral}
                    referCode={wallet?.referCode}
                    format={n => (hidden ? '••••' : money(n, currency))}
                  />
                </ScrollView>
              )}
              {panel === 'currency' && (
                <CurrencyChoices
                  value={currency}
                  disabled={busy}
                  onChange={code => {
                    changeCurrency(code);
                    setPanel(null);
                  }}
                />
              )}
              {panel === 'notifications' && (
                <ScrollView>
                  {!!wallet?.notices?.length && (
                    <View style={s.noticeList}>
                      <Text style={s.noticeHeading}>
                        {t('notifications.announcements')}
                      </Text>
                      {wallet.notices.map(n => (
                        <View key={n.id} style={s.notice}>
                          <View style={s.noticeIcon}>
                            <Icon name="bell" color={accent} size={18} />
                          </View>
                          <View style={s.grow}>
                            <Text style={s.bold}>{n.title}</Text>
                            <Text style={s.body}>{n.body}</Text>
                            <Text style={s.small}>
                              {day(n.time)} · {clock(n.time)}
                            </Text>
                          </View>
                        </View>
                      ))}
                      <Text style={s.noticeHeading}>
                        {t('notifications.activity')}
                      </Text>
                    </View>
                  )}
                  {wallet && (wallet.currency ?? 'BDT') === currency ? (
                    wallet.events.length ? (
                      wallet.events
                        .slice(0, 10)
                        .map(e => (
                          <Row key={e.id} e={e} currency={currency} showTime />
                        ))
                    ) : (
                      <Empty text={t('notifications.empty', { currency })} />
                    )
                  ) : (
                    <Text style={s.body}>{problem || t('loading')}</Text>
                  )}
                </ScrollView>
              )}
            </View>
          </SafeAreaView>
        )}
      </Modal>
      <LiveChat
        visible={chatOpen}
        onClose={closeChat}
        load={loadChat}
        fileUrl={path => api + path}
      />
      <DepositPage
        visible={action === 'deposit' && actionCurrency.current === currency}
        page={wallet?.depositPage}
        currency={currency}
        presets={settings.presets[currency]}
        busy={busy}
        error={error}
        mediaUrl={path => api + path}
        onClose={() => setAction(null)}
        onSubmit={submitDeposit}
      />
      <DepositPage
        kind="withdraw"
        visible={action === 'withdraw' && actionCurrency.current === currency}
        page={wallet?.withdrawPage}
        currency={currency}
        available={wallet?.available ?? wallet?.balance ?? 0}
        busy={busy}
        error={error}
        mediaUrl={path => api + path}
        onClose={() => setAction(null)}
        onSubmit={submitWithdraw}
      />
      <Modal
        visible={action === 'trade' && actionCurrency.current === currency}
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
                    ? title(action)
                    : ''}
                </Text>
                <Pressable
                  accessibilityLabel={t('a11y.close')}
                  disabled={busy}
                  onPress={() => setAction(null)}
                >
                  <Icon name="close" />
                </Pressable>
              </View>
              <Text style={s.sheetNote}>
                {t(
                  action === 'deposit'
                    ? 'sheet.depositNote'
                    : action === 'trade'
                    ? 'sheet.tradeNote'
                    : 'sheet.withdrawNote',
                )}
              </Text>
              {(action === 'deposit' || action === 'withdraw') &&
                !!settings.instructions?.[action] && (
                  <Text style={s.sheetNote} selectable>
                    {settings.instructions[action]}
                  </Text>
                )}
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
                    label={t('sheet.amountIn', { currency })}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    style={s.amountInput}
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <Text style={s.small}>
                    {t('sheet.available', {
                      amount: money(
                        wallet?.available ?? wallet?.balance ?? 0,
                        currency,
                      ),
                    })}
                  </Text>
                </>
              )}
              {action === 'trade' && wallet && (
                <Text style={s.sheetNote}>
                  {t('sheet.estimate', {
                    rate: rateText(wallet.rate),
                    pnl: pnl(
                      estimateTrade(parseAmount(amount, currency), wallet.rate),
                      currency,
                    ),
                  })}
                </Text>
              )}
              {err}
              <Button
                label={
                  action === 'deposit'
                    ? t('sheet.addFunds', {
                        amount: money(
                          parseAmount(amount, currency) || 0,
                          currency,
                        ),
                      })
                    : action === 'trade'
                    ? t('sheet.confirmTrade')
                    : t('sheet.submit')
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
  const [language, setLanguage] = useState<Language | null>(null);
  const end = useCallback((message: string) => {
    sessionToken = '';
    setNotice(message);
    setSession(null);
    clearSession().catch(() =>
      Alert.alert(t('auth.notRemoved'), t('auth.notRemovedBody')),
    );
  }, []);
  useEffect(() => {
    onSessionExpired = () => end(t('auth.expired'));
    let mounted = true;
    loadLanguage().then(lang => mounted && setLanguage(lang));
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
      {loading || !language ? (
        <SafeAreaView style={[s.app, s.center]}>
          <ActivityIndicator color={accent} />
        </SafeAreaView>
      ) : (
        <LanguageProvider initial={language}>
          {session ? (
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
              request={request}
              mediaUrl={path => (path.startsWith('/') ? api + path : path)}
              onSignIn={(next, remember) => {
                sessionToken = next.token;
                setSession(next);
                if (remember)
                  saveSession(next).catch(() =>
                    Alert.alert(t('auth.notSaved'), t('auth.notSavedBody')),
                  );
              }}
            />
          )}
        </LanguageProvider>
      )}
    </SafeAreaProvider>
  );
}
const s = S.create({
  app: { flex: 1, backgroundColor: '#f5f7f6' },
  homePage: { flexGrow: 1, paddingTop: 18, gap: 20 },
  dashboard: { backgroundColor: '#e0eaf4' },
  topbar: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 9,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#d1dfe9',
    borderColor: '#bdcfdc',
    borderWidth: 1,
  },
  screenName: { flex: 1, fontSize: 22, fontWeight: '800', color: '#112e49' },
  currencyButton: {
    paddingHorizontal: 10,
    minHeight: 40,
    justifyContent: 'center',
  },
  currencyText: { color: '#215669', fontSize: 13, fontWeight: '700' },
  bell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderColor: '#c5d5e1',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeList: { gap: 10, marginBottom: 10 },
  noticeHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: muted,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  notice: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#eef6f2',
  },
  noticeIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#d9eee4',
  },
  supportButton: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#17354d',
    elevation: 4,
    shadowColor: '#17354d',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  multiline: { minHeight: 120, paddingVertical: 14, textAlignVertical: 'top' },
  noticeDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#e17b49',
    right: 9,
    top: 8,
  },
  menuOverlay: { flex: 1, backgroundColor: '#142c4180' },
  drawer: {
    height: '100%',
    width: '75%',
    maxWidth: 340,
    backgroundColor: '#edf3f8',
    padding: 20,
    gap: 10,
  },
  popover: {
    alignSelf: 'flex-end',
    margin: 14,
    width: '86%',
    maxWidth: 380,
    maxHeight: '80%',
    backgroundColor: '#f4f8fb',
    padding: 18,
    borderRadius: 22,
    gap: 12,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 12,
  },
  currentItem: { backgroundColor: '#d4e6e9' },
  referLabel: { flex: 1 },
  referCount: {
    minWidth: 28,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
    backgroundColor: '#112e49',
    alignItems: 'center',
  },
  referCountText: { color: '#f6b98a', fontSize: 14, fontWeight: '800' },
  dismiss: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  spacer: { flex: 1 },
  page: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 88, gap: 16 },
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
  // Profile
  profileHead: { alignItems: 'center' },
  profileLink: { flexDirection: 'row', alignItems: 'center' },
  fullWidth: { alignSelf: 'stretch', gap: 12 },
  avatarWrap: { width: 104, height: 104 },
  avatar: { width: 104, height: 104, borderRadius: 52 },
  avatarEmpty: {
    backgroundColor: '#e3efe9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: accent, fontSize: 34, fontWeight: '700' },
  cameraBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: accent,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 18,
  },
  dangerLink: { color: '#b3261e' },
  drawerLanguage: {
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: line,
  },
  languageTitle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  languageCompact: { alignSelf: 'flex-end', minWidth: 240 },
  readonly: { color: muted },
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
  inputBoxMultiline: { alignItems: 'flex-start' },
  fieldIcon: { marginRight: 10 },
  fieldIconTop: { marginRight: 10, marginTop: 15 },
  fieldHint: { color: muted, fontSize: 12, fontVariant: ['tabular-nums'] },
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
  supportHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  supportBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e2f1e9',
  },
  supportHeadText: { flex: 1, gap: 4 },
  sheetClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8edeb',
  },
});
