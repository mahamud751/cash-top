import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from './Visuals';
import type { Referral } from './Wallet';
import { digits, t } from './i18n';

const navy = '#112e49';
const teal = '#176771';
const muted = '#556477';

// The dashboard's "Refer & earn" card: the user's refer code, how many friends
// joined and deposited, the commission earned, and the admin's rules. Hidden
// when the admin has turned both commissions off.
export function ReferralCard({
  referral,
  referCode,
  format,
}: {
  referral?: Referral;
  referCode?: string;
  /** Writes an amount in the chosen currency (or hides it). */
  format: (amount: number) => string;
}) {
  if (!referral || !referCode) return null;
  const { depositBonus, dailyRate, dailyMin, active } = referral;
  if (depositBonus <= 0 && dailyRate <= 0) return null;
  const percent = digits(String(dailyRate / 100)) + '%';
  const reached = active >= dailyMin;
  const progress = Math.min(1, active / dailyMin);
  return (
    <View style={r.card}>
      <View style={r.top}>
        <View style={r.badge}>
          <Icon name="gift" size={20} color={teal} />
        </View>
        <Text maxFontSizeMultiplier={1.3} style={r.title}>
          {t('refer.title')}
        </Text>
        <View style={r.code}>
          <Text maxFontSizeMultiplier={1.3} style={r.codeText}>
            {digits(referCode)}
          </Text>
        </View>
      </View>
      <View style={r.stats}>
        {(
          [
            [t('refer.invited'), digits(String(referral.invited))],
            [t('refer.deposited'), digits(String(active))],
            [t('refer.earned'), format(referral.earned)],
          ] as const
        ).map(([label, value]) => (
          <View key={label} style={r.stat}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.3}
              style={r.value}
            >
              {value}
            </Text>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={r.label}>
              {label}
            </Text>
          </View>
        ))}
      </View>
      {depositBonus > 0 && (
        <Text maxFontSizeMultiplier={1.3} style={r.rule}>
          {t(
            referral.depositMode === 'every'
              ? 'refer.depositEvery'
              : 'refer.depositFirst',
            { amount: format(depositBonus) },
          )}
        </Text>
      )}
      {dailyRate > 0 && (
        <View style={r.daily}>
          <Text maxFontSizeMultiplier={1.3} style={r.rule}>
            {reached
              ? t('refer.dailyActive', {
                  rate: percent,
                  amount: format(referral.teamDeposit),
                })
              : t('refer.dailyGoal', {
                  count: digits(String(dailyMin)),
                  rate: percent,
                })}
          </Text>
          <View style={r.track}>
            <View style={[r.fill, { flex: progress }]} />
            <View style={{ flex: 1 - progress }} />
          </View>
          <Text maxFontSizeMultiplier={1.3} style={r.progress}>
            {t('refer.progress', {
              count: digits(String(Math.min(active, dailyMin))),
              total: digits(String(dailyMin)),
            })}
          </Text>
        </View>
      )}
    </View>
  );
}

const r = StyleSheet.create({
  card: {
    backgroundColor: '#f4f7fa',
    borderColor: '#c3d4e2',
    borderWidth: 1,
    borderRadius: 24,
    padding: 16,
    gap: 12,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#e3f0ea',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, color: navy, fontSize: 18, fontWeight: '800' },
  code: {
    backgroundColor: navy,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  codeText: {
    color: '#f6b98a',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  stats: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#dde6ee',
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  value: { color: navy, fontSize: 17, fontWeight: '800' },
  label: { color: muted, fontSize: 12, textAlign: 'center' },
  rule: { color: '#22384d', fontSize: 14, lineHeight: 20 },
  daily: { gap: 6 },
  track: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#d5e0ea',
    overflow: 'hidden',
  },
  fill: { backgroundColor: teal, borderRadius: 4 },
  progress: { color: teal, fontSize: 13, fontWeight: '700' },
});
