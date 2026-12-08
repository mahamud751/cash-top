import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from './i18n';
import { Icon } from './Visuals';
import type { Learn, LearnCard } from './Wallet';

const navy = '#112e49';
const teal = '#176771';
const muted = '#556477';

// A card picture, or a book icon when there is none or it fails to load.
function Picture({ uri, style }: { uri: string; style: object }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed)
    return (
      <Image
        source={{ uri }}
        style={style}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        onError={() => setFailed(true)}
      />
    );
  return (
    <View style={[style, l.placeholder]}>
      <Icon name="book" size={26} color={teal} />
    </View>
  );
}

// The dashboard's LEARN section: the admin's cards, each opening a page with
// its picture, title and text. Hidden when the admin has written no cards.
export function LearnSection({
  learn,
  mediaUrl,
}: {
  learn?: Learn;
  /** Turns a served path such as /media/… into a full URL. */
  mediaUrl: (path: string) => string;
}) {
  const [open, setOpen] = useState<LearnCard | null>(null);
  const cards = learn?.cards.filter(card => card.title) ?? [];
  if (!cards.length) return null;
  const uri = (path: string) => (path ? mediaUrl(path) : '');
  return (
    <View style={l.section}>
      <Text maxFontSizeMultiplier={1.3} style={l.heading}>
        {learn?.heading || 'LEARN'}
      </Text>
      {cards.map((card, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={card.title}
          onPress={() => setOpen(card)}
          style={({ pressed }) => [l.card, pressed && l.pressed]}
        >
          <Picture uri={uri(card.image)} style={l.thumb} />
          <View style={l.cardText}>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={l.title}>
              {card.title}
            </Text>
            {!!card.summary && (
              <Text
                numberOfLines={3}
                maxFontSizeMultiplier={1.3}
                style={l.summary}
              >
                {card.summary}
              </Text>
            )}
          </View>
          <Icon name="chevron" size={18} color={teal} />
        </Pressable>
      ))}
      <Modal
        visible={!!open}
        animationType="slide"
        onRequestClose={() => setOpen(null)}
      >
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={l.page}>
          <View style={l.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.close')}
              onPress={() => setOpen(null)}
              style={l.back}
            >
              <Icon name="close" color={navy} size={20} />
            </Pressable>
            <Text numberOfLines={1} style={l.headerTitle}>
              {learn?.heading || 'LEARN'}
            </Text>
          </View>
          {open && (
            <ScrollView contentContainerStyle={l.content}>
              {!!open.image && <Picture uri={uri(open.image)} style={l.hero} />}
              <Text selectable style={l.pageTitle}>
                {open.title}
              </Text>
              {!!open.summary && (
                <Text selectable style={l.pageSummary}>
                  {open.summary}
                </Text>
              )}
              {!!open.body && (
                <Text selectable style={l.body}>
                  {open.body}
                </Text>
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const l = StyleSheet.create({
  section: {
    backgroundColor: '#f4f7fa',
    borderColor: '#c3d4e2',
    borderWidth: 1,
    borderRadius: 24,
    padding: 16,
    gap: 10,
  },
  heading: {
    color: navy,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#dde6ee',
    padding: 10,
  },
  pressed: { opacity: 0.7 },
  thumb: { width: 72, height: 72, borderRadius: 14 },
  placeholder: {
    backgroundColor: '#e3f0ea',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: navy, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  summary: { color: muted, fontSize: 13, lineHeight: 19 },
  page: { flex: 1, backgroundColor: '#e0eaf4' },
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
  headerTitle: {
    flex: 1,
    color: navy,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1,
  },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  hero: { width: '100%', aspectRatio: 16 / 9, borderRadius: 20 },
  pageTitle: { color: navy, fontSize: 22, lineHeight: 30, fontWeight: '800' },
  pageSummary: { color: teal, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  body: { color: '#22384d', fontSize: 15, lineHeight: 24 },
});
