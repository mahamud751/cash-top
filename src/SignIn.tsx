import React, { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet as S,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardGradient, ProviderIcon, Icon, type IconName } from './Visuals';
import type { Session } from './Wallet';

const teal = '#105967',
  navy = '#132e48',
  gold = '#dda949';
const login = 'লগইন করুন',
  create = 'নতুন অ্যাকাউন্ট খুলুন';
const identifierLabel = 'ইউজার আইডি বা মোবাইল নম্বর';
const passwordLabel = 'পাসওয়ার্ড';

function Field({
  label,
  icon,
  required,
  secret,
  ...props
}: TextInputProps & {
  label: string;
  icon: IconName;
  required?: boolean;
  secret?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>
        {label}
        {required && <Text style={s.star}> *</Text>}
      </Text>
      <View style={s.inputBox}>
        <Icon name={icon} size={18} color={teal} />
        <TextInput
          {...props}
          accessibilityLabel={label}
          style={s.input}
          placeholderTextColor="#617586"
          autoCapitalize={props.autoCapitalize ?? 'none'}
          autoCorrect={false}
          secureTextEntry={secret && !visible}
        />
        {secret && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label + (visible ? ' লুকান' : ' দেখুন')}
            hitSlop={8}
            onPress={() => setVisible(!visible)}
          >
            <Icon name="eye" size={18} color={visible ? teal : '#607182'} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Button({
  title,
  icon,
  secondary,
  disabled,
  onPress,
}: {
  title: string;
  icon: IconName;
  secondary?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[s.button, disabled && s.dim]}
    >
      <CardGradient
        from={secondary ? '#39939f' : '#105c69'}
        to={secondary ? '#4a709a' : '#143758'}
      />
      {secondary && <Icon name={icon} color="#f8da90" size={18} />}
      <Text style={s.buttonText}>{title}</Text>
      {!secondary && <Icon name={icon} color="#f8cf70" size={18} />}
    </Pressable>
  );
}

const errors: Record<string, string> = {
  'Invalid referral code': 'রেফারেল কোডটি সঠিক নয়।',
  'Incorrect email or password':
    'ইউজার আইডি, মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়।',
  'Enter a valid mobile number or user ID':
    'সঠিক মোবাইল নম্বর বা ID-95820 এর মতো একটি আইডি লিখুন।',
  'Mobile number or user ID is already registered':
    'এই মোবাইল নম্বর বা ইউজার আইডি দিয়ে ইতিমধ্যে অ্যাকাউন্ট খোলা হয়েছে।',
  'Enter a valid email': 'সঠিক ইমেইল ঠিকানা লিখুন।',
  'Email is already registered':
    'এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট খোলা হয়েছে।',
};
export function SignIn({
  notice,
  request,
  onSignIn,
}: {
  notice: string;
  request: <T>(path: string, body: object) => Promise<T>;
  onSignIn: (session: Session, remember: boolean) => void;
}) {
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState(''),
    [id, setId] = useState(''),
    [email, setEmail] = useState('');
  const [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState('');
  const [code, setCode] = useState(''),
    [verified, setVerified] = useState('');
  const [remember, setRemember] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(notice);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    pending = useRef(false);
  function switchPage() {
    setSignup(!signup);
    setError('');
    setId('');
    setPassword('');
    setConfirm('');
    setEmail('');
    setName('');
    setCode('');
    setVerified('');
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  async function run(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(errors[message] || message || 'আবার চেষ্টা করুন।');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function demo() {
    return run(async () => {
      const d = await request<{ identifier: string; password: string }>(
        '/auth/demo',
        { registration: signup },
      );
      setId(d.identifier);
      setPassword(d.password);
      if (signup) {
        setName('ডেমো ব্যবহারকারী');
        setConfirm(d.password);
        setEmail('');
        setCode('TVP-2026');
        setVerified('');
      }
    });
  }
  function submit() {
    return run(async () => {
      if (!id.trim() || !password || (signup && !name.trim()))
        throw Error('প্রয়োজনীয় তথ্য পূরণ করুন।');
      if (signup && password.length < 6)
        throw Error('কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।');
      if (signup && password !== confirm)
        throw Error('পাসওয়ার্ড দুটি মিলছে না।');
      const session = signup
        ? await request<Session>('/auth/register', {
            name,
            phone: id,
            email: email.trim(),
            password,
            referral: code.trim(),
          })
        : await request<Session>('/auth/login', {
            identifier: id.trim(),
            password,
          });
      onSignIn(session, signup || remember);
    });
  }
  const demoButton = (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={s.pill}
      onPress={demo}
    >
      <Icon name="spark" size={15} color={gold} />
      <Text style={s.pillText}>ডেমো পূরণ</Text>
    </Pressable>
  );
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.page}
        >
          <View style={s.row}>
            <View style={s.pill}>
              <View style={s.shield}>
                <Icon name="admin" size={15} color="#f4ce79" />
              </View>
              <Text style={s.pillText}>
                {signup ? 'ট্রেডভল্ট প্রো' : 'লগইন পেজ'}
              </Text>
            </View>
            {signup ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={s.pill}
                onPress={switchPage}
              >
                <Text style={s.pillText}>← লগইন পেজে ফিরুন</Text>
              </Pressable>
            ) : (
              demoButton
            )}
          </View>
          {!signup && (
            <View style={s.hero}>
              <CardGradient from="#115c6d" to="#163859" />
              <View style={s.medallion}>
                <Icon name="trend" size={30} color="#f1bc56" />
              </View>
              <Text style={s.heroTitle}>ট্রেডভল্ট প্রো</Text>
              <Text style={s.heroSub}>আপনার অ্যাকাউন্টে প্রবেশ করুন</Text>
            </View>
          )}
          <View style={[s.card, signup ? s.signupCard : s.loginCard]}>
            {signup && (
              <>
                <View style={s.heading}>
                  <View style={s.flex}>
                    <Text style={s.title}>{create}</Text>
                    <Text style={s.sub}>
                      সঠিক তথ্য দিয়ে আপনার ট্রেডিং অ্যাকাউন্ট তৈরি করুন
                    </Text>
                  </View>
                  {demoButton}
                </View>
                <Field
                  label="পূর্ণ নাম"
                  required
                  icon="user"
                  placeholder="আপনার পূর্ণ নাম লিখুন"
                  autoCapitalize="words"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChangeText={setName}
                />
              </>
            )}
            <Field
              label={signup ? 'মোবাইল নম্বর বা ইউজার আইডি' : identifierLabel}
              required={signup}
              icon={signup ? 'phone' : 'addUser'}
              placeholder={
                signup
                  ? '01XXXXXXXXX অথবা ID-95820'
                  : 'ID-84920 অথবা মোবাইল নম্বর'
              }
              autoComplete="username"
              maxLength={254}
              value={id}
              onChangeText={setId}
            />
            {signup && (
              <Field
                label="ইমেইল (ঐচ্ছিক)"
                icon="mail"
                placeholder="name@example.com (ঐচ্ছিক)"
                keyboardType="email-address"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChangeText={setEmail}
              />
            )}
            <Field
              key={signup ? 'new' : 'current'}
              label={passwordLabel}
              required={signup}
              secret
              icon="lock"
              placeholder={
                signup ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড' : 'আপনার পাসওয়ার্ড দিন'
              }
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={password}
              maxLength={128}
              onChangeText={setPassword}
            />
            {signup ? (
              <>
                <Field
                  label="পাসওয়ার্ড নিশ্চিত করুন"
                  required
                  secret
                  icon="key"
                  placeholder="পাসওয়ার্ডটি পুনরায় লিখুন"
                  autoComplete="new-password"
                  value={confirm}
                  maxLength={128}
                  onChangeText={setConfirm}
                />
                <View style={s.referral}>
                  <View style={s.row}>
                    <View style={s.inline}>
                      <Icon name="addUser" size={16} color={teal} />
                      <Text style={s.label}>রেফারেল কোড</Text>
                    </View>
                    <Text style={s.bonus}>বোনাস সুবিধা</Text>
                  </View>
                  <View style={s.inline}>
                    <View style={[s.inputBox, s.flex, s.codeBox]}>
                      <Icon name="gift" size={16} color={teal} />
                      <TextInput
                        accessibilityLabel="রেফারেল কোড"
                        placeholder="যেমন: TVP-2026"
                        placeholderTextColor="#617586"
                        autoCapitalize="characters"
                        value={code}
                        onChangeText={v => {
                          setCode(v);
                          setVerified('');
                        }}
                        style={s.input}
                      />
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      style={s.verify}
                      disabled={busy}
                      onPress={() =>
                        run(async () => {
                          const checked = await request<{ code: string }>(
                            '/auth/referral',
                            { code },
                          );
                          setVerified(checked.code);
                        })
                      }
                    >
                      <Text style={s.verifyText}>
                        {verified && verified === code.trim().toUpperCase()
                          ? '✓ যাচাই হয়েছে'
                          : '◎ যাচাই করুন'}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={s.sub}>
                    রেফারেল কোড থাকলে দিয়ে ‘যাচাই করুন’ চাপুন (ডেমো কোড:
                    TVP-2026 বা GOLD100)।
                  </Text>
                </View>
              </>
            ) : (
              <View style={s.row}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: remember }}
                  onPress={() => setRemember(!remember)}
                  style={s.inline}
                >
                  <View style={[s.checkbox, remember && s.checked]}>
                    <Text style={s.tick}>{remember ? '✓' : ''}</Text>
                  </View>
                  <Text style={s.small}>মনে রাখুন</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    Alert.alert(
                      'পাসওয়ার্ড পুনরুদ্ধার',
                      'আপনার ইউজার আইডি বা মোবাইল নম্বর দিয়ে অ্যাকাউন্টের অ্যাডমিনের সঙ্গে যোগাযোগ করুন। তিনি আপনার পরিচয় যাচাই করে পাসওয়ার্ড রিসেট করতে পারবেন।',
                    )
                  }
                >
                  <Text style={s.link}>পাসওয়ার্ড ভুলে গেছেন?</Text>
                </Pressable>
              </View>
            )}
            {!!error && (
              <Text accessibilityRole="alert" style={s.error}>
                {error}
              </Text>
            )}
            <Button
              title={busy ? 'অপেক্ষা করুন…' : signup ? create : login}
              icon="enter"
              disabled={busy}
              onPress={submit}
            />
            {!signup && (
              <>
                <Button
                  title="নতুন অ্যাকাউন্ট খুলুন (রেজিস্ট্রেশন)"
                  secondary
                  icon="addUser"
                  disabled={busy}
                  onPress={switchPage}
                />
                <View style={s.inline}>
                  <View style={s.rule} />
                  <Text style={s.small}>অথবা সরাসরি লগইন করুন</Text>
                  <View style={s.rule} />
                </View>
                <View style={s.inline}>
                  {['Google', 'Facebook', 'Instagram'].map(provider => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={provider + ' লগইন বর্তমানে অনুপলব্ধ'}
                      key={provider}
                      style={s.social}
                      onPress={() =>
                        Alert.alert(
                          provider,
                          'এই লগইন পদ্ধতি এখনও চালু হয়নি। আপনার ইউজার আইডি বা মোবাইল নম্বর দিয়ে লগইন করুন।',
                        )
                      }
                    >
                      <ProviderIcon provider={provider} />
                      <Text style={s.socialName}>{provider}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const s = S.create({
  screen: { flex: 1, backgroundColor: '#e2ebf4' },
  flex: { flex: 1 },
  page: {
    padding: 18,
    paddingVertical: 22,
    gap: 14,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 22,
    borderColor: '#d6bc8c',
    borderWidth: 0.8,
    backgroundColor: '#f7f5f0',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  pillText: { fontSize: 12, fontWeight: '700', color: teal },
  shield: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#143d50',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    borderRadius: 22,
    borderColor: '#c8ae79',
    borderWidth: 0.8,
    alignItems: 'center',
    overflow: 'hidden',
    justifyContent: 'center',
    paddingVertical: 18,
    minHeight: 160,
  },
  medallion: {
    height: 62,
    width: 62,
    borderRadius: 31,
    borderColor: gold,
    borderWidth: 2,
    backgroundColor: '#193c53',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#fff' },
  heroSub: { fontSize: 13, color: '#e1ecf3' },
  card: {
    borderColor: '#d8c79e',
    borderWidth: 0.8,
    borderRadius: 24,
    padding: 19,
    gap: 13,
  },
  loginCard: { paddingTop: 30, backgroundColor: '#dce7f1' },
  signupCard: { backgroundColor: '#f4f8fc' },
  heading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingBottom: 14,
    borderBottomColor: '#d8e1e7',
    borderBottomWidth: 1,
  },
  title: { color: '#122b44', fontSize: 23, fontWeight: '800' },
  sub: { color: '#4d6273', fontSize: 12, lineHeight: 18 },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: '700', color: navy, marginLeft: 3 },
  star: { color: '#a97718' },
  inputBox: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: '#c5d4e2',
    backgroundColor: '#e8f0f7',
    borderRadius: 15,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingHorizontal: 13,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: navy,
    paddingHorizontal: 0,
    paddingVertical: 8,
  },
  checkbox: {
    width: 16,
    height: 16,
    borderWidth: 1,
    borderColor: teal,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: teal },
  tick: { fontSize: 12, color: 'white', lineHeight: 14 },
  small: { fontSize: 12, fontWeight: '600', color: '#324b61' },
  link: { fontSize: 12, fontWeight: '700', color: teal },
  button: {
    minHeight: 52,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 15,
    borderWidth: 0.8,
    borderColor: '#c9b786',
    padding: 9,
  },
  buttonText: {
    color: 'white',
    fontWeight: '800',
    fontSize: 17,
    textAlign: 'center',
  },
  dim: { opacity: 0.65 },
  rule: { height: 1, backgroundColor: '#d8c7a2', flex: 1 },
  social: {
    flex: 1,
    minHeight: 64,
    borderWidth: 1,
    borderColor: '#c8d6e3',
    backgroundColor: '#eaf2f9',
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  socialName: { fontSize: 10, color: navy, fontWeight: '800' },
  referral: {
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#deca9c',
    borderRadius: 16,
    backgroundColor: '#f4f3ee',
  },
  bonus: {
    fontSize: 11,
    color: '#896321',
    backgroundColor: '#f2ead6',
    borderRadius: 10,
    paddingHorizontal: 7,
  },
  verify: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: teal,
  },
  verifyText: { fontSize: 12, color: '#fff', fontWeight: '700' },
  codeBox: { backgroundColor: '#fcfcfc' },
  error: { color: '#9a302e', fontSize: 13 },
});
