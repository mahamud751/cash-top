import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { launchImageLibrary } from 'react-native-image-picker';
import { Icon } from './Visuals';
import { locale, t, useLanguage } from './i18n';
import type { ChatMessage } from './Wallet';

type Load = (
  route: string,
  body?: object,
) => Promise<{ messages: ChatMessage[] }>;

const ink = '#10201b';
const muted = '#66736e';
const navy = '#17354d';
const accent = '#0f6b4f';
const POLL_MS = 2500;
const EMOJIS = [
  '😀',
  '😁',
  '😂',
  '🤣',
  '😊',
  '😍',
  '🥰',
  '😘',
  '😎',
  '🤔',
  '😅',
  '😢',
  '😭',
  '😡',
  '😱',
  '🙄',
  '😴',
  '🤗',
  '🙏',
  '👍',
  '👎',
  '👌',
  '✌️',
  '👏',
  '🙌',
  '💪',
  '🤝',
  '👋',
  '❤️',
  '💔',
  '🔥',
  '⭐',
  '🎉',
  '✅',
  '❌',
  '⚠️',
  '💰',
  '💵',
  '📈',
  '📉',
];

const newRequestId = () =>
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const clock = (time: number) =>
  new Date(time).toLocaleTimeString(locale(), {
    hour: '2-digit',
    minute: '2-digit',
  });

// Adds new messages to the list, keeping it in id order without duplicates.
function merge(list: ChatMessage[], next: ChatMessage[]) {
  if (!next.length) return list;
  const byId = new Map(list.map(m => [m.id, m]));
  for (const m of next) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function LiveChatButton({
  unread,
  onPress,
  right,
  bottom,
}: {
  unread: number;
  onPress: () => void;
  right: number;
  bottom: number;
}) {
  useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        unread
          ? `${t('chat.title')}, ${t('chat.unread', { count: unread })}`
          : t('chat.title')
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        { right, bottom },
        pressed && styles.pressed,
      ]}
    >
      <Icon name="headset" color="#fff" size={26} />
      <Text style={styles.fabLabel} numberOfLines={1}>
        {t('chat.short')}
      </Text>
      {unread > 0 && (
        <View style={styles.fabBadge}>
          <Text style={styles.fabBadgeText}>{unread > 9 ? '9+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function LiveChat({
  visible,
  onClose,
  load,
  fileUrl,
}: {
  visible: boolean;
  onClose: () => void;
  load: Load;
  /** Turns a served path such as /media/c/… into a full URL. */
  fileUrl: (path: string) => string;
}) {
  useLanguage();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const lastId = useRef(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pending = useRef({ text: '', requestId: '' });

  const add = useCallback((next: ChatMessage[]) => {
    setMessages(list => {
      const merged = merge(list, next);
      lastId.current = merged[merged.length - 1]?.id ?? 0;
      return merged;
    });
  }, []);

  // Load the conversation when it opens, then check for replies every few seconds.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const result = await load(`/chat?after=${lastId.current}`);
        if (active) {
          add(result.messages);
          setLoading(false);
        }
      } catch {
        if (active) setLoading(false);
      } finally {
        busy = false;
      }
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [visible, load, add]);

  async function attach() {
    if (sending) return;
    setEmojiOpen(false);
    const result = await launchImageLibrary({
      mediaType: 'photo',
      maxWidth: 1600,
      maxHeight: 1600,
      quality: 0.8,
      includeBase64: true,
      selectionLimit: 1,
    });
    if (result.didCancel) return;
    const asset = result.assets?.[0];
    // 2 MB of photo is about 2.8 million base64 characters.
    if (result.errorCode || !asset?.base64 || asset.base64.length > 2790000) {
      setProblem(t('chat.fileFailed'));
      return;
    }
    setSending(true);
    setProblem('');
    try {
      const sent = await load('/chat', {
        text: '',
        file: { data: asset.base64, name: asset.fileName ?? '' },
        requestId: newRequestId(),
        after: lastId.current,
      });
      add(sent.messages);
    } catch {
      setProblem(t('chat.failed'));
    } finally {
      setSending(false);
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    // A retry of the same text reuses its id, so it is never stored twice.
    if (pending.current.text !== text)
      pending.current = { text, requestId: newRequestId() };
    setSending(true);
    setProblem('');
    try {
      const result = await load('/chat', {
        text,
        requestId: pending.current.requestId,
        after: lastId.current,
      });
      add(result.messages);
      setDraft('');
      pending.current = { text: '', requestId: '' };
    } catch {
      setProblem(t('chat.failed'));
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent={false}
    >
      <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Icon name="headset" color="#fff" size={22} />
              <View style={styles.online} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>{t('chat.title')}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {t('chat.subtitle')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('a11y.close')}
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <Icon name="close" size={18} color={ink} />
            </Pressable>
          </View>
          <ScrollView
            ref={scroll}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() =>
              scroll.current?.scrollToEnd({ animated: true })
            }
          >
            {loading && !messages.length ? (
              <ActivityIndicator color={accent} style={styles.loading} />
            ) : !messages.length ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Icon name="headset" color={accent} size={30} />
                </View>
                <Text style={styles.emptyText}>{t('chat.empty')}</Text>
              </View>
            ) : (
              messages.map(m => {
                if (m.ended)
                  return (
                    <View key={m.id} style={styles.endedRow}>
                      <Text style={styles.ended}>
                        {t('chat.ended')} · {clock(m.time)}
                      </Text>
                    </View>
                  );
                const mine = m.sender === 'user';
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.row,
                      mine ? styles.rowMine : styles.rowTheirs,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        mine ? styles.bubbleMine : styles.bubbleTheirs,
                      ]}
                    >
                      {!mine && (
                        <Text style={styles.sender}>{t('chat.support')}</Text>
                      )}
                      {m.fileType === 'image' && !!m.file && (
                        <Pressable
                          accessibilityRole="imagebutton"
                          accessibilityLabel={t('chat.photo')}
                          onPress={() => Linking.openURL(fileUrl(m.file!))}
                        >
                          <Image
                            source={{ uri: fileUrl(m.file) }}
                            style={styles.photo}
                            resizeMode="cover"
                          />
                        </Pressable>
                      )}
                      {m.fileType === 'pdf' && !!m.file && (
                        <Pressable
                          accessibilityRole="link"
                          onPress={() => Linking.openURL(fileUrl(m.file!))}
                          style={[styles.doc, mine && styles.docMine]}
                        >
                          <Icon
                            name="file"
                            size={22}
                            color={mine ? '#fff' : accent}
                          />
                          <Text
                            numberOfLines={2}
                            style={[styles.docName, mine && styles.textMine]}
                          >
                            {m.fileName || 'PDF'}
                          </Text>
                        </Pressable>
                      )}
                      {!!m.text && (
                        <Text style={[styles.text, mine && styles.textMine]}>
                          {m.text}
                        </Text>
                      )}
                      <Text style={[styles.time, mine && styles.timeMine]}>
                        {clock(m.time)}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
          {!!problem && <Text style={styles.problem}>{problem}</Text>}
          {emojiOpen && (
            <View style={styles.emojiPanel}>
              {EMOJIS.map(emoji => (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={emoji}
                  onPress={() => setDraft(d => d + emoji)}
                  style={({ pressed }) => [
                    styles.emojiKey,
                    pressed && styles.emojiPressed,
                  ]}
                >
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.composer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.emoji')}
              accessibilityState={{ expanded: emojiOpen }}
              onPress={() => setEmojiOpen(open => !open)}
              style={({ pressed }) => [
                styles.tool,
                emojiOpen && styles.toolOn,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="smile" size={22} color={emojiOpen ? accent : muted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.attach')}
              disabled={sending}
              onPress={attach}
              style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
            >
              <Icon name="attach" size={22} color={muted} />
            </Pressable>
            <TextInput
              style={styles.input}
              placeholder={t('chat.placeholder')}
              placeholderTextColor="#8a9691"
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setEmojiOpen(false)}
              multiline
              maxLength={2000}
              editable={!sending}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
              disabled={!draft.trim() || sending}
              onPress={send}
              style={({ pressed }) => [
                styles.send,
                (!draft.trim() || sending) && styles.sendOff,
                pressed && styles.pressed,
              ]}
            >
              {sending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Icon name="send" color="#fff" size={20} />
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  fab: {
    position: 'absolute',
    minWidth: 64,
    height: 64,
    paddingHorizontal: 6,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: navy,
    elevation: 5,
    shadowColor: navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  fabLabel: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 1,
  },
  fabBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: '#e5533d',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: '#e9eef2' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#dfe6e3',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  online: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#2fbf71',
    borderWidth: 2,
    borderColor: '#fff',
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontWeight: '800', color: ink },
  subtitle: { fontSize: 13, color: muted },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8edeb',
  },
  list: { flex: 1 },
  listContent: { padding: 14, gap: 8, flexGrow: 1 },
  loading: { marginTop: 40 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 30,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#d9eee4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    textAlign: 'center',
    color: muted,
    fontSize: 15,
    lineHeight: 22,
  },
  row: { flexDirection: 'row' },
  endedRow: { alignItems: 'center', marginVertical: 6 },
  ended: {
    fontSize: 12,
    color: muted,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
    borderRadius: 16,
  },
  bubbleMine: { backgroundColor: accent, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: '#fff', borderBottomLeftRadius: 4 },
  sender: { fontSize: 12, fontWeight: '700', color: accent, marginBottom: 2 },
  text: { fontSize: 15, lineHeight: 21, color: ink },
  textMine: { color: '#fff' },
  time: { fontSize: 11, color: muted, alignSelf: 'flex-end', marginTop: 2 },
  timeMine: { color: '#cfe8dd' },
  problem: {
    color: '#b3261e',
    fontSize: 13,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#dfe6e3',
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
    color: ink,
    backgroundColor: '#eef2f0',
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { backgroundColor: '#9fb8ae' },
  tool: {
    width: 40,
    height: 44,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolOn: { backgroundColor: '#e2f1e9' },
  emojiPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#dfe6e3',
  },
  emojiKey: {
    width: '10%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  emojiPressed: { backgroundColor: '#eef2f0' },
  emoji: { fontSize: 24 },
  photo: {
    width: 220,
    height: 220,
    borderRadius: 12,
    marginBottom: 4,
    backgroundColor: '#dfe6e3',
  },
  doc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#eef2f0',
    marginBottom: 4,
    maxWidth: 240,
  },
  docMine: { backgroundColor: 'rgba(255,255,255,0.15)' },
  docName: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: ink },
});
