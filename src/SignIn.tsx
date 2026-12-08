import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { languageNames, languages, t, useLanguage, type Key } from './i18n';

const teal = '#105967',
  navy = '#132e48',
  gold = '#dda949';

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
            accessibilityLabel={t(visible ? 'signin.hide' : 'signin.show', {
              label,
            })}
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

// Server messages shown on this page, in the chosen language.
const errors: Record<string, Key> = {
  'Invalid referral code': 'signin.errReferral',
  'Incorrect email or password': 'signin.errLogin',
  'Enter a valid mobile number or user ID': 'signin.errMobile',
  'Mobile number or user ID is already registered': 'signin.errMobileTaken',
  'Enter a valid email': 'signin.errEmail',
  'Email is already registered': 'signin.errEmailTaken',
};
function LanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  return (
    <View
      style={s.langs}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('signin.language')}
    >
      <Icon name="globe" size={15} color={teal} />
      {languages.map(code => (
        <Pressable
          key={code}
          accessibilityRole="radio"
          accessibilityState={{ selected: code === language }}
          onPress={() => setLanguage(code)}
          style={[s.lang, code === language && s.langOn]}
        >
          <Text style={[s.langText, code === language && s.langTextOn]}>
            {languageNames[code]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
type Referrer = { code: string; name: string; photo: string };
function ReferrerAvatar({ uri, name }: { uri: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed)
    return (
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri }}
        style={s.refPhoto}
        onError={() => setFailed(true)}
      />
    );
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(word => Array.from(word)[0] ?? '')
    .join('');
  return (
    <View style={[s.refPhoto, s.refInitials]}>
      <Text style={s.refInitialsText}>{initials || '?'}</Text>
    </View>
  );
}
// The logo and texts the admin sets for this page in the console.
type LoginText = 'welcome' | 'recoverTitle' | 'recoverBody';
type LoginPage = {
  logo: string;
  socialLogos?: Partial<Record<string, string>>;
  texts: Partial<Record<string, Partial<Record<LoginText, string>>>>;
};
// Kept for the next time the page opens, such as after signing out.
let savedLoginPage: LoginPage | null = null;

export function SignIn({
  notice,
  request,
  mediaUrl,
  onSignIn,
}: {
  notice: string;
  request: <T>(path: string, body: object) => Promise<T>;
  /** Turns a served photo path such as /media/… into a full URL. */
  mediaUrl: (path: string) => string;
  onSignIn: (session: Session, remember: boolean) => void;
}) {
  const { language } = useLanguage();
  const [loginPage, setLoginPage] = useState(savedLoginPage);
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    let current = true;
    request<LoginPage>('/auth/login-page', {})
      .then(page => {
        savedLoginPage = page;
        if (current) {
          setLoginPage(page);
          setLogoFailed(false);
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [request]);
  // The admin's text for this language, or the app's own when there is none.
  const pageText = (key: LoginText) =>
    loginPage?.texts?.[language]?.[key]?.trim() || t(`signin.${key}`);
  const logo = loginPage?.logo && !logoFailed ? mediaUrl(loginPage.logo) : '';
  // Uploaded logos for the "Or sign in with" buttons that failed to load.
  const [failedSocial, setFailedSocial] = useState<string[]>([]);
  const socialLogo = (provider: string) => {
    const path = loginPage?.socialLogos?.[provider];
    return path && !failedSocial.includes(path) ? mediaUrl(path) : '';
  };
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState(''),
    [id, setId] = useState(''),
    [email, setEmail] = useState('');
  const [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState('');
  const [code, setCode] = useState(''),
    [referrer, setReferrer] = useState<Referrer | null>(null),
    [referralState, setReferralState] = useState<
      'idle' | 'checking' | 'found' | 'invalid'
    >('idle');
  // Looks up the referral code shortly after the user stops typing.
  useEffect(() => {
    const value = code.trim();
    setReferrer(null);
    // Wait for all four digits before looking the code up.
    if (!signup || value.length < 4) {
      setReferralState('idle');
      return;
    }
    setReferralState('checking');
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = await request<Referrer>('/auth/referral', {
          code: value,
        });
        if (!current) return;
        setReferrer(found);
        setReferralState('found');
      } catch {
        if (current) setReferralState('invalid');
      }
    }, 500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code, signup, request]);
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
      setError(
        errors[message] ? t(errors[message]) : message || t('signin.errRetry'),
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function submit() {
    return run(async () => {
      if (!id.trim() || !password || (signup && !name.trim()))
        throw Error(t('signin.errRequired'));
      // Accounts are opened and signed in to with a mobile number only.
      if (!/^\+?\d{10,15}$/.test(id.replace(/[\s-]/g, '')))
        throw Error(t('signin.errMobile'));
      if (
        signup &&
        code.trim() &&
        (code.trim().length < 4 || referralState === 'invalid')
      )
        throw Error(t('signin.errReferral'));
      if (signup && password.length < 6) throw Error(t('signin.errShort'));
      if (signup && password !== confirm) throw Error(t('signin.errMismatch'));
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
          <View style={[s.row, s.topRow]}>
            {signup ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={s.pill}
                onPress={switchPage}
              >
                <Text style={s.pillText}>{t('signin.back')}</Text>
              </Pressable>
            ) : (
              <View style={s.pill}>
                <View style={s.shield}>
                  <Icon name="admin" size={15} color="#f4ce79" />
                </View>
                <Text style={s.pillText}>{t('signin.page')}</Text>
              </View>
            )}
            <LanguageSwitch />
          </View>
          {!signup && (
            <View style={s.hero}>
              <CardGradient from="#115c6d" to="#163859" />
              <View style={s.medallion}>
                {logo ? (
                  <Image
                    source={{ uri: logo }}
                    style={s.medallionLogo}
                    accessibilityIgnoresInvertColors
                    onError={() => setLogoFailed(true)}
                  />
                ) : (
                  <Icon name="trend" size={30} color="#f1bc56" />
                )}
              </View>
              <Text style={s.heroSub}>{pageText('welcome')}</Text>
            </View>
          )}
          <View style={[s.card, signup ? s.signupCard : s.loginCard]}>
            {signup && (
              <>
                <View style={s.heading}>
                  <View style={s.flex}>
                    <Text style={s.title}>{t('signin.create')}</Text>
                    <Text style={s.sub}>{t('signin.createSub')}</Text>
                  </View>
                </View>
                <Field
                  label={t('signin.name')}
                  required
                  icon="user"
                  placeholder={t('signin.namePlaceholder')}
                  autoCapitalize="words"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChangeText={setName}
                />
              </>
            )}
            <Field
              label={t('signin.mobile')}
              required={signup}
              icon="phone"
              keyboardType="phone-pad"
              autoComplete="username"
              maxLength={254}
              value={id}
              onChangeText={setId}
            />
            {signup && (
              <Field
                label={t('signin.email')}
                icon="mail"
                placeholder={t('signin.emailPlaceholder')}
                keyboardType="email-address"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChangeText={setEmail}
              />
            )}
            <Field
              key={signup ? 'new' : 'current'}
              label={t('signin.password')}
              required={signup}
              secret
              icon="lock"
              placeholder={
                signup
                  ? t('signin.newPassword')
                  : t('signin.passwordPlaceholder')
              }
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={password}
              maxLength={128}
              onChangeText={setPassword}
            />
            {signup ? (
              <>
                <Field
                  label={t('signin.confirm')}
                  required
                  secret
                  icon="key"
                  placeholder={t('signin.confirmPlaceholder')}
                  autoComplete="new-password"
                  value={confirm}
                  maxLength={128}
                  onChangeText={setConfirm}
                />
                <View style={s.referral}>
                  <View style={s.row}>
                    <View style={s.inline}>
                      <Icon name="addUser" size={16} color={teal} />
                      <Text style={s.label}>{t('signin.referral')}</Text>
                    </View>
                    <Text style={s.bonus}>{t('signin.bonus')}</Text>
                  </View>
                  <View style={[s.inputBox, s.codeBox]}>
                    <Icon name="gift" size={16} color={teal} />
                    <TextInput
                      accessibilityLabel={t('signin.referral')}
                      placeholder={t('signin.referralPlaceholder')}
                      placeholderTextColor="#617586"
                      keyboardType="number-pad"
                      maxLength={4}
                      value={code}
                      onChangeText={v => setCode(v.replace(/\D/g, ''))}
                      style={s.input}
                    />
                    {referralState === 'checking' && (
                      <ActivityIndicator size="small" color={teal} />
                    )}
                    {referralState === 'found' && (
                      <Text style={s.refOk}>✓</Text>
                    )}
                  </View>
                  {referralState === 'found' && referrer && (
                    <View style={s.refCard} accessibilityLiveRegion="polite">
                      {referrer.name ? (
                        <ReferrerAvatar
                          uri={referrer.photo ? mediaUrl(referrer.photo) : ''}
                          name={referrer.name}
                        />
                      ) : (
                        <View style={[s.refPhoto, s.refInitials]}>
                          <Icon name="gift" size={22} color={teal} />
                        </View>
                      )}
                      <View style={s.flex}>
                        <Text style={s.refName} numberOfLines={1}>
                          {referrer.name || t('signin.promo')}
                        </Text>
                        <Text style={s.sub}>
                          {referrer.name
                            ? t('signin.referredYou')
                            : t('signin.codeOk')}
                        </Text>
                      </View>
                    </View>
                  )}
                  {referralState === 'invalid' ? (
                    <Text style={s.error} accessibilityLiveRegion="polite">
                      {t('signin.codeNotFound')}
                    </Text>
                  ) : (
                    referralState !== 'found' && (
                      <Text style={s.sub}>{t('signin.codeHint')}</Text>
                    )
                  )}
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
                  <Text style={s.small}>{t('signin.remember')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    Alert.alert(
                      pageText('recoverTitle'),
                      pageText('recoverBody'),
                    )
                  }
                >
                  <Text style={s.link}>{t('signin.forgot')}</Text>
                </Pressable>
              </View>
            )}
            {!!error && (
              <Text accessibilityRole="alert" style={s.error}>
                {error}
              </Text>
            )}
            <Button
              title={
                busy
                  ? t('signin.wait')
                  : signup
                  ? t('signin.create')
                  : t('signin.login')
              }
              icon="enter"
              disabled={busy}
              onPress={submit}
            />
            {!signup && (
              <>
                <Button
                  title={t('signin.register')}
                  secondary
                  icon="addUser"
                  disabled={busy}
                  onPress={switchPage}
                />
                <View style={s.inline}>
                  <View style={s.rule} />
                  <Text style={s.small}>{t('signin.or')}</Text>
                  <View style={s.rule} />
                </View>
                <View style={s.inline}>
                  {['Google', 'Facebook', 'Instagram'].map(provider => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('signin.unavailable', { provider })}
                      key={provider}
                      style={s.social}
                      onPress={() =>
                        Alert.alert(provider, t('signin.unavailableBody'))
                      }
                    >
                      {socialLogo(provider) ? (
                        <Image
                          source={{ uri: socialLogo(provider) }}
                          style={s.socialLogo}
                          accessibilityIgnoresInvertColors
                          onError={() => {
                            const path = loginPage?.socialLogos?.[provider];
                            if (path) setFailedSocial(list => [...list, path]);
                          }}
                        />
                      ) : (
                        <ProviderIcon provider={provider} />
                      )}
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
  medallionLogo: { width: 58, height: 58, borderRadius: 29 },
  socialLogo: { width: 22, height: 22, resizeMode: 'contain' },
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
  codeBox: { backgroundColor: '#fcfcfc' },
  topRow: { flexWrap: 'wrap', rowGap: 10 },
  langs: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    paddingLeft: 9,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#deca9c',
    backgroundColor: '#f7f4ec',
  },
  lang: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 14 },
  langOn: { backgroundColor: teal },
  langText: { fontSize: 12, fontWeight: '700', color: teal },
  langTextOn: { color: '#fff' },
  refOk: { fontSize: 18, fontWeight: '800', color: '#1d8a5b' },
  refCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#e6f3ee',
    borderWidth: 1,
    borderColor: '#bfe0d2',
  },
  refPhoto: { width: 48, height: 48, borderRadius: 24 },
  refInitials: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#c7dce0',
  },
  refInitialsText: { color: teal, fontWeight: '800', fontSize: 17 },
  refName: { fontSize: 16, fontWeight: '800', color: navy },
  error: { color: '#9a302e', fontSize: 13 },
});
