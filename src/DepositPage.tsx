import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { t, useLanguage } from './i18n';
import { Icon } from './Visuals';
import {
  inputAmount,
  money,
  parseAmount,
  type Currency,
  type DepositPage as Page,
} from './Wallet';

const ink = '#10201b';
const muted = '#66736e';
const accent = '#0f6b4f';
const line = '#e6eae8';
const whatsappGreen = '#25d366';
const tileColors = ['#e8f3ff', '#fff1e6', '#eaf7ef', '#f3ecff', '#fff7d6'];

// Opens a chat with the number in WhatsApp (or the web page if the app is missing).
export function openWhatsApp(number: string) {
  const digitsOnly = number.replace(/\D/g, '');
  Linking.openURL(`https://wa.me/${digitsOnly}`).catch(() =>
    Alert.alert(t('deposit.whatsappFailed', { number })),
  );
}

export function WhatsAppIcon({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Circle cx={24} cy={24} r={24} fill={whatsappGreen} />
      {/* Speech bubble with its tail at the bottom left. */}
      <Path
        d="M24 11.5a12.5 12.5 0 0 0-10.8 18.8L11.5 36.5l6.4-1.7A12.5 12.5 0 1 0 24 11.5z"
        fill="none"
        stroke="#fff"
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      {/* Phone handset. */}
      <Path
        transform="translate(16.6 16.6) scale(0.62)"
        d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"
        fill="#fff"
      />
    </Svg>
  );
}

// A payment logo, or the first letters of its name until the admin uploads one.
function Logo({
  uri,
  name,
  index,
  large,
}: {
  uri?: string;
  name: string;
  index: number;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const box = large ? p.binanceLogo : p.logo;
  if (uri && !failed)
    return (
      <Image
        source={{ uri }}
        resizeMode="contain"
        onError={() => setFailed(true)}
        style={box}
        accessibilityLabel={name}
      />
    );
  return (
    <View
      accessibilityLabel={name}
      style={[
        box,
        p.logoEmpty,
        { backgroundColor: tileColors[index % tileColors.length] },
      ]}
    >
      <Text style={p.logoLetters}>
        {name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '•'}
      </Text>
    </View>
  );
}

// The commission on a withdrawal in minor units, rounded half up like the server.
export const commissionOf = (amount: number, basisPoints: number) =>
  Math.floor((amount * basisPoints + 5000) / 10000);

// The "How to deposit" and "How to withdraw" pages. Both show the admin's
// steps, WhatsApp icon, payment logos and Binance box; the form at the bottom
// asks for an order ID (deposit) or an amount with its commission (withdraw).
export function DepositPage({
  kind = 'deposit',
  visible,
  page,
  currency,
  presets = [],
  available = 0,
  busy,
  error,
  mediaUrl,
  onClose,
  onSubmit,
}: {
  kind?: 'deposit' | 'withdraw';
  visible: boolean;
  page?: Page;
  currency: Currency;
  presets?: number[];
  available?: number;
  busy: boolean;
  error: string;
  mediaUrl: (path: string) => string;
  onClose: () => void;
  /** payTo is where a withdrawal is sent: a method of the page and an account. */
  onSubmit: (
    amount: number,
    orderId: string,
    payTo?: { method: string; account: string },
  ) => void;
}) {
  const withdraw = kind === 'withdraw';
  const { language } = useLanguage();
  // The admin's text for the user's language, or the main text.
  const shown = (key: 'title' | 'steps' | 'binanceTitle' | 'binanceText') =>
    (language !== 'en' && page?.translations?.[language]?.[key]) ||
    page?.[key] ||
    '';
  const [amount, setAmount] = useState(presets[0] ?? 0);
  const [typed, setTyped] = useState('');
  const [orderId, setOrderId] = useState('');
  // Kept between openings, so a user who withdraws again need not retype them.
  const [payMethod, setPayMethod] = useState('');
  const [account, setAccount] = useState('');
  const [bad, setBad] = useState<'' | 'method' | 'account' | 'amount'>('');
  const [problem, setProblem] = useState('');
  const missing = !!problem;
  const setMissing = (on: boolean) =>
    setProblem(on ? t('deposit.orderMissing') : '');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const atTop = useRef(true);
  // Start fresh, at the top, every time the page opens.
  useEffect(() => {
    if (!visible) return;
    atTop.current = true;
    scroll.current?.scrollTo({ y: 0, animated: false });
    setAmount(presets[0] ?? 0);
    setTyped('');
    setOrderId('');
    setMissing(false);
    setBad('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, currency]);
  const logo = (url: string) =>
    url ? (url.startsWith('/') ? mediaUrl(url) : url) : undefined;
  const rate = page?.commission ?? 0;
  const requested = parseAmount(typed, currency);
  const valid = Number.isSafeInteger(requested) && requested > 0;
  const fee = valid ? commissionOf(requested, rate) : 0;
  const methods = page?.methods.map(m => m.name) ?? [];
  // A method the admin has since removed no longer counts as chosen.
  const chosen = methods.includes(payMethod) ? payMethod : '';
  const fail = (field: typeof bad, message: string) => {
    setBad(field);
    setProblem(message);
  };
  const submit = () => {
    if (withdraw) {
      if (methods.length && !chosen)
        return fail('method', t('withdraw.methodMissing'));
      if (!account.trim()) return fail('account', t('withdraw.accountMissing'));
      if (!valid) return fail('amount', t('sheet.invalid', { currency }));
      if (requested > available) return fail('amount', t('withdraw.tooMuch'));
      setBad('');
      setProblem('');
      return onSubmit(requested, '', {
        method: chosen,
        account: account.trim(),
      });
    }
    const id = orderId.trim();
    if (!id) return setMissing(true);
    setMissing(false);
    onSubmit(amount, id);
  };
  const shownError = problem || error;
  // Keeps the field above the keyboard once it has opened.
  const showForm = () =>
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={p.app}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={p.fill}
        >
          <View style={p.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.close')}
              disabled={busy}
              onPress={onClose}
              style={p.back}
            >
              <Icon name="close" color={ink} size={20} />
            </Pressable>
            <Text numberOfLines={1} style={p.title}>
              {shown('title') ||
                t(withdraw ? 'action.withdraw' : 'entry.depositOther')}
            </Text>
          </View>
          <ScrollView
            ref={scroll}
            onContentSizeChange={() => {
              // Only the first layout after opening; later changes keep the place.
              if (!atTop.current) return;
              atTop.current = false;
              scroll.current?.scrollTo({ y: 0, animated: false });
            }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={p.content}
          >
            <View style={p.card}>
              <View style={p.stepsRow}>
                <Text style={[p.body, p.flex]} selectable>
                  {shown('steps')}
                </Text>
                {!!page?.whatsapp && (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={t('deposit.whatsapp')}
                    onPress={() => openWhatsApp(page.whatsapp)}
                    hitSlop={8}
                    style={({ pressed }) => pressed && p.pressed}
                  >
                    <WhatsAppIcon />
                  </Pressable>
                )}
              </View>
              {!!page?.methods.length && (
                <>
                  <Text style={p.label}>{t('deposit.methods')}</Text>
                  <View style={p.logos}>
                    {page.methods.map((method, i) => (
                      <View key={`${i}-${method.name}`} style={p.method}>
                        <Logo
                          uri={logo(method.logo)}
                          name={method.name}
                          index={i}
                        />
                        <Text numberOfLines={1} style={p.methodName}>
                          {method.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
            {!!page && !withdraw && (
              <View style={[p.card, p.binance]}>
                <View style={p.flex}>
                  <Text style={p.cardTitle}>{shown('binanceTitle')}</Text>
                  <Text style={p.body} selectable>
                    {shown('binanceText')}
                  </Text>
                </View>
                <Logo
                  uri={logo(page.binanceLogo)}
                  name={page.binanceTitle}
                  index={1}
                  large
                />
              </View>
            )}
            <View style={p.card}>
              {withdraw ? (
                <>
                  {!!methods.length && (
                    <>
                      <Text style={p.label}>{t('withdraw.method')}</Text>
                      <View style={p.chips}>
                        {methods.map(name => (
                          <Pressable
                            key={name}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: chosen === name }}
                            onPress={() => {
                              setPayMethod(name);
                              if (bad === 'method') fail('', '');
                            }}
                            style={[
                              p.chip,
                              chosen === name && p.presetOn,
                              bad === 'method' && p.inputError,
                            ]}
                          >
                            <Text
                              numberOfLines={1}
                              style={[
                                p.presetText,
                                chosen === name && p.presetTextOn,
                              ]}
                            >
                              {name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                  <Text style={p.label}>{t('withdraw.account')}</Text>
                  <TextInput
                    accessibilityLabel={t('withdraw.account')}
                    value={account}
                    onChangeText={text => {
                      setAccount(text);
                      if (bad === 'account') fail('', '');
                    }}
                    placeholder={t('withdraw.accountPlaceholder')}
                    placeholderTextColor="#9aa5a0"
                    selectionColor={accent}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={80}
                    returnKeyType="done"
                    onFocus={showForm}
                    style={[p.input, bad === 'account' && p.inputError]}
                  />
                  <Text style={p.label}>
                    {t('sheet.amountIn', { currency })}
                  </Text>
                  <TextInput
                    accessibilityLabel={t('sheet.amountIn', { currency })}
                    value={typed}
                    onChangeText={text => {
                      setTyped(text);
                      if (bad === 'amount') fail('', '');
                    }}
                    placeholder="0.00"
                    placeholderTextColor="#9aa5a0"
                    selectionColor={accent}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    onFocus={showForm}
                    style={[
                      p.input,
                      p.amountInput,
                      bad === 'amount' && p.inputError,
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setTyped(inputAmount(available, currency));
                      setProblem('');
                    }}
                  >
                    <Text style={p.small}>
                      {t('sheet.available', {
                        amount: money(available, currency),
                      })}
                    </Text>
                  </Pressable>
                  <View style={p.summary}>
                    <View style={p.summaryRow}>
                      <Text style={p.summaryLabel}>
                        {t('withdraw.commission', { rate: rate / 100 })}
                      </Text>
                      <Text style={p.summaryValue}>
                        {fee ? '−' : ''}
                        {money(fee, currency)}
                      </Text>
                    </View>
                    <View style={[p.summaryRow, p.summaryTotal]}>
                      <Text style={p.receiveLabel}>
                        {t('withdraw.receive')}
                      </Text>
                      <Text style={p.receiveValue}>
                        {money(valid ? requested - fee : 0, currency)}
                      </Text>
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <Text style={p.label}>{t('deposit.amount')}</Text>
                  <View style={p.presets}>
                    {presets.map(n => (
                      <Pressable
                        key={n}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: amount === n }}
                        onPress={() => setAmount(n)}
                        style={[p.preset, amount === n && p.presetOn]}
                      >
                        <Text
                          style={[p.presetText, amount === n && p.presetTextOn]}
                        >
                          {money(n, currency)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={p.label}>{t('deposit.orderId')}</Text>
                  <TextInput
                    accessibilityLabel={t('deposit.orderId')}
                    value={orderId}
                    onChangeText={text => {
                      setOrderId(text);
                      if (missing) setMissing(false);
                    }}
                    placeholder={t('deposit.orderPlaceholder')}
                    placeholderTextColor="#9aa5a0"
                    selectionColor={accent}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={80}
                    returnKeyType="done"
                    onFocus={showForm}
                    style={[p.input, missing && p.inputError]}
                  />
                </>
              )}
              {!!shownError && (
                <Text accessibilityRole="alert" style={p.error}>
                  {shownError}
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                accessibilityState={{ disabled: busy, busy }}
                onPress={submit}
                style={({ pressed }) => [
                  p.submit,
                  pressed && p.pressed,
                  busy && p.disabled,
                ]}
              >
                <Text style={p.submitText}>
                  {busy
                    ? t('wait')
                    : t(withdraw ? 'withdraw.submit' : 'deposit.submit')}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const p = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#e0eaf4' },
  fill: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    color: ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  content: { padding: 16, paddingTop: 6, gap: 14 },
  card: {
    backgroundColor: '#fff',
    borderColor: line,
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  stepsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  body: { fontSize: 14.5, lineHeight: 21, color: '#2c3a35' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: ink, marginBottom: 4 },
  label: { fontSize: 13, fontWeight: '700', color: muted },
  logos: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  method: { width: '20%', alignItems: 'center', gap: 5 },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#fff',
  },
  binanceLogo: {
    width: 72,
    height: 72,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#fff',
  },
  logoEmpty: { alignItems: 'center', justifyContent: 'center' },
  logoLetters: { fontWeight: '800', fontSize: 15, color: '#33505c' },
  methodName: { fontSize: 11, color: muted, maxWidth: '96%' },
  binance: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: {
    flexGrow: 1,
    minWidth: '45%',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#f6f8f7',
    alignItems: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#f6f8f7',
  },
  presetOn: { borderColor: accent, backgroundColor: '#e2f1e9' },
  presetText: { fontWeight: '700', color: ink },
  presetTextOn: { color: accent },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#f6f8f7',
    paddingHorizontal: 14,
    fontSize: 16,
    color: ink,
  },
  inputError: { borderColor: '#c2412d' },
  amountInput: { fontSize: 22, fontWeight: '700' },
  small: { fontSize: 13, color: muted },
  summary: {
    borderRadius: 14,
    backgroundColor: '#f6f8f7',
    padding: 14,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  summaryTotal: {
    borderTopWidth: 1,
    borderTopColor: line,
    paddingTop: 8,
  },
  summaryLabel: { fontSize: 14, color: muted },
  summaryValue: { fontSize: 14, fontWeight: '700', color: '#b3261e' },
  receiveLabel: { fontSize: 15, fontWeight: '700', color: ink },
  receiveValue: { fontSize: 17, fontWeight: '800', color: accent },
  error: { color: '#b3261e', fontSize: 13.5 },
  submit: {
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { fontWeight: '700', fontSize: 16, color: '#fff' },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.55 },
});
