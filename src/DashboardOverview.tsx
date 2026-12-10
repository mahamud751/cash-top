import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CardGradient, Icon, IncomeWave } from './Visuals';
import { ReferralCard } from './Referral';
import { money, type Wallet, type Currency } from './Wallet';
import { digits, t, useLanguage } from './i18n';

// money() already writes digits in the chosen language's script.
const amount = (n: number, c: Currency) =>
  (n < 0 ? '−' : '') + money(n, c).replace(/[.][0০]{2}$/, '');
const navy = '#112e49';
const teal = '#176771';

function Avatar({
  uri,
  name,
  member,
}: {
  uri?: string;
  name: string;
  member?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const style = member ? d.profile : d.traderImage;
  if (uri && !failed) {
    return (
      <Image
        accessibilityLabel={name}
        source={{ uri }}
        style={style}
        onError={() => setFailed(true)}
      />
    );
  }
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(word => Array.from(word)[0])
    .join('');
  return (
    <View style={[style, d.initials]}>
      <Text style={d.initialText}>{initials || '—'}</Text>
    </View>
  );
}

export function DashboardOverview({
  wallet,
  currency,
  hidden,
  toggle,
  apiBase,
  onTrade,
  onProfile,
}: {
  wallet: Wallet;
  currency: Currency;
  hidden: boolean;
  toggle: () => void;
  apiBase: string;
  onTrade: () => void;
  onProfile?: () => void;
}) {
  useLanguage();
  const now = new Date();
  // Profit and loss cover today (device time), compared with yesterday.
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const previousStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  ).getTime();
  let profit = 0,
    loss = 0,
    previousIncome = 0;
  const events = wallet.events;
  const reversed = new Set(events.map(e => e.reverses));
  const entries = events.filter(
    e => !e.reverses && !reversed.has(e.id) && e.status === 'completed',
  );
  for (const entry of entries) {
    const effect =
      entry.kind === 'expense'
        ? -entry.amount
        : entry.kind === 'income' || entry.kind === 'trade'
        ? entry.amount
        : 0;
    const earned = Math.max(0, effect);
    if (entry.time >= start) {
      profit += earned;
      loss += Math.max(0, -effect);
    } else if (entry.time >= previousStart) previousIncome += earned;
  }
  const growth = previousIncome
    ? ((profit - previousIncome) * 100) / previousIncome
    : null;
  const total = profit + loss;
  const share = total ? Math.round((1000 * profit) / total) / 10 : 0;
  const lossShare = total ? Math.round((100 - share) * 10) / 10 : 0;
  const settled = entries.filter(e => e.kind === 'trade');
  const trader = wallet.trader;
  const name = wallet.name || t('home.demoAccount');
  const photoUri = (url?: string) =>
    url?.startsWith('/media/') ? apiBase + url : url;
  const deskName = trader?.name || wallet.settings?.name || t('home.desk');
  const wins = settled.filter(e => e.amount > 0).length;
  // The admin can set the numbers on the trader card; otherwise they are the
  // user's own trades.
  const fixed = wallet.settings?.traderStats;
  const winRate =
    fixed?.winRate ??
    (settled.length ? Math.round((wins * 100) / settled.length) : null);
  const tradeCount = fixed?.trades ?? settled.length;
  const shown = (n: number) => (hidden ? '••••' : amount(n, currency));
  return (
    <>
      <View style={d.hero}>
        <CardGradient from="#104c5c" to="#215d79" />
        <Pressable
          style={d.heroLeft}
          accessibilityRole="button"
          accessibilityLabel={t('a11y.toggleIncome')}
          onPress={toggle}
        >
          <View style={d.line}>
            <Text style={d.light}>{t('home.income')}</Text>
            <Text style={d.code}>{currency}</Text>
          </View>
          <View style={d.waveRow}>
            <View style={d.waveText}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={d.balance}>
                {shown(wallet.balance)}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={d.heroTag}>
                {growth === null
                  ? shown(profit)
                  : (growth < 0 ? '↘ ' : '↗ +') +
                    digits(growth.toFixed(1)) +
                    '%'}{' '}
                {t('home.today')}
              </Text>
            </View>
            <IncomeWave />
          </View>
        </Pressable>
        <Pressable
          style={d.identity}
          accessibilityRole="button"
          accessibilityLabel={t('a11y.editProfile')}
          disabled={!onProfile}
          onPress={onProfile}
        >
          <Avatar
            key={wallet.photo}
            uri={photoUri(wallet.photo)}
            name={name}
            member
          />
          <Text numberOfLines={2} adjustsFontSizeToFit style={d.name}>
            {name}
          </Text>
          <Text style={d.id}>
            {t('dash.referNo', { id: digits(wallet.referCode || '—') })}
          </Text>
        </Pressable>
      </View>
      {wallet.settings?.traderVisible !== false && (
        <Pressable
          onPress={onTrade}
          accessibilityRole="button"
          style={d.trader}
        >
          {/* Photo with name and title on top; badges wrap onto their own
              row below, so long names and large system fonts never overlap. */}
          <View style={d.traderTop}>
            <Avatar
              key={trader?.photo}
              uri={photoUri(trader?.photo)}
              name={deskName}
            />
            <View style={d.details}>
              <Text
                numberOfLines={2}
                maxFontSizeMultiplier={1.3}
                style={d.traderName}
              >
                {deskName}
              </Text>
              <Text
                numberOfLines={2}
                maxFontSizeMultiplier={1.3}
                style={d.caption}
              >
                {trader?.title || t('home.simulated')}
              </Text>
            </View>
          </View>
          <View style={d.pills}>
            <View style={d.today}>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={d.todayText}
              >
                {t('home.period')}
              </Text>
              <View style={d.todayIcon}>
                <Icon name="clock" size={13} color={teal} />
              </View>
            </View>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={d.demo}>
              {trader?.market} · {t('home.demo')}
            </Text>
            {wallet.settings?.features.trade === false ? (
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={[d.status, d.statusOff]}
              >
                {t('home.tradingOff')}
              </Text>
            ) : (
              <View style={d.status}>
                <View style={d.liveDot} />
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  style={d.statusText}
                >
                  {t('home.tradingLive')}
                </Text>
              </View>
            )}
          </View>
          {wallet.settings?.traderStatsVisible !== false && (
            <Text maxFontSizeMultiplier={1.3} style={d.result}>
              {t('home.success')}{' '}
              {winRate !== null ? digits(winRate) + '%' : '—'} ·{' '}
              {wallet.settings?.features.trade === false
                ? t('home.tradingOff')
                : t(tradeCount === 1 ? 'home.trade' : 'home.trades', {
                    count: tradeCount,
                  })}
            </Text>
          )}
        </Pressable>
      )}
      <View style={d.panel}>
        <View style={d.line}>
          <Text style={d.title}>{t('home.pnl')}</Text>
          <Text style={d.period}>{t('home.period')}</Text>
        </View>
        <View style={d.cards}>
          {[true, false].map(gain => (
            <View key={String(gain)} style={d.metric}>
              <CardGradient
                from={gain ? '#176778' : '#b6494c'}
                to={gain ? '#309d90' : '#d66b42'}
              />
              <View style={d.line}>
                <Text style={d.light}>
                  {gain ? t('home.profit') : t('home.loss')}
                </Text>
                <Text style={d.arrow}>{gain ? '↗' : '↘'}</Text>
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={d.value}>
                {gain ? '+' : '−'}
                {shown(gain ? profit : loss)}
              </Text>
              <Text style={d.ratio}>
                {t('home.ratio', { value: gain ? share : lossShare })}
              </Text>
            </View>
          ))}
        </View>
        <View style={d.line}>
          <Text style={d.gain}>{t('home.profitShare', { value: share })}</Text>
          <Text style={d.loss}>
            {t('home.lossShare', { value: lossShare })}
          </Text>
        </View>
        <View style={d.track}>
          {total > 0 && (
            <>
              <View style={[d.profitBar, { flex: profit }]} />
              <View style={[d.lossBar, { flex: loss }]} />
            </>
          )}
        </View>
      </View>
      <ReferralCard
        referral={wallet.referral}
        referCode={wallet.referCode}
        format={n => (hidden ? '••••' : amount(n, currency))}
      />
    </>
  );
}

const d = StyleSheet.create({
  initials: {
    backgroundColor: '#c7dce0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: { color: teal, fontWeight: '700', fontSize: 21 },
  hero: {
    flexDirection: 'row',
    borderRadius: 28,
    backgroundColor: '#155669',
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 14,
    elevation: 4,
  },
  heroLeft: {
    flex: 1.7,
    justifyContent: 'center',
    paddingRight: 12,
    gap: 6,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  light: { color: '#edf7f4', fontSize: 13 },
  code: {
    color: '#faba86',
    fontSize: 11,
    fontWeight: '700',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#9a9073',
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#466467',
  },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  waveText: { flex: 1, gap: 6 },
  balance: { fontSize: 28, fontWeight: '800', color: '#fff' },
  heroTag: {
    alignSelf: 'flex-start',
    color: '#b6e6dc',
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: '#206d76',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  identity: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderLeftWidth: 1,
    borderColor: '#518090',
    paddingLeft: 10,
  },
  profile: {
    height: 60,
    width: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#efaa7f',
  },
  name: { color: '#fff', fontWeight: '700', fontSize: 15, textAlign: 'center' },
  id: {
    color: '#ffbc85',
    backgroundColor: '#173e50',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 2,
    fontWeight: '700',
    fontSize: 11,
    overflow: 'hidden',
  },
  trader: {
    flexGrow: 0.8,
    backgroundColor: '#f1ebe3',
    borderRadius: 25,
    padding: 16,
    borderWidth: 1,
    borderColor: '#dcd6ce',
    gap: 12,
    minHeight: 102,
  },
  traderTop: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  traderImage: {
    height: 60,
    width: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: teal,
  },
  details: { flex: 1, minWidth: 0, gap: 2 },
  traderName: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: navy },
  today: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 3,
    paddingVertical: 3,
    borderRadius: 18,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e3ddd4',
  },
  todayText: { fontSize: 12, fontWeight: '700', color: navy },
  todayIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e3f0ea',
  },
  demo: {
    fontSize: 11,
    color: teal,
    fontWeight: '700',
    backgroundColor: '#d8e8df',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  // Bangla and Hindi glyphs are taller; an explicit line height stops clipping.
  caption: { fontSize: 13, lineHeight: 20, color: '#556477' },
  result: { color: teal, fontSize: 12, fontWeight: '700' },
  panel: {
    flexGrow: 2,
    justifyContent: 'space-evenly',
    backgroundColor: '#dbe8f3',
    borderColor: '#c3d4e2',
    borderWidth: 1,
    borderRadius: 24,
    padding: 16,
    gap: 14,
  },
  title: { color: navy, fontSize: 18, fontWeight: '800' },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#d5eee6',
    borderRadius: 15,
    paddingHorizontal: 9,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  statusOff: {
    backgroundColor: '#f3dcd8',
    color: '#a5403f',
    fontSize: 11,
    fontWeight: '700',
  },
  statusText: { color: '#17725f', fontSize: 11, fontWeight: '700' },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#1f9d78',
  },
  period: {
    backgroundColor: '#cbddeb',
    color: '#315c73',
    borderRadius: 15,
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
  cards: { flexDirection: 'row', gap: 10 },
  metric: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 17,
    padding: 13,
    gap: 9,
    justifyContent: 'space-between',
    minHeight: 114,
  },
  arrow: {
    color: 'white',
    backgroundColor: '#ffffff29',
    width: 23,
    height: 23,
    textAlign: 'center',
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: 16,
  },
  value: { fontSize: 22, fontWeight: '800', color: 'white' },
  ratio: {
    color: '#f5faf8',
    backgroundColor: '#00000016',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: 11,
  },
  gain: { fontWeight: '700', color: teal },
  loss: { fontWeight: '700', color: '#ac4544' },
  profitBar: { backgroundColor: '#238c89' },
  lossBar: { backgroundColor: '#ce6049' },
  track: {
    height: 7,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#bfceda',
    flexDirection: 'row',
    marginTop: -7,
  },
});
