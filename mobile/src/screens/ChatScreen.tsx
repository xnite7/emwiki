import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { timeAgo } from '../api';
import { useAuth } from '../auth';
import { colors } from '../theme';
import type { RootStackParams } from '../navigation';

type Message = { id: number; from_user_id: string; message: string; created_at: number };

export default function ChatScreen({ route }: NativeStackScreenProps<RootStackParams, 'Chat'>) {
  const { userId, listingId } = route.params;
  const { user, request, refreshUnread } = useAuth();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const loadSeq = useRef(0);

  const query = `with_user_id=${encodeURIComponent(userId)}${listingId ? `&listing_id=${listingId}` : ''}`;

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const data = await request<{ messages: Message[] }>(`/api/trades/messages?${query}`);
      if (seq !== loadSeq.current) return; // an older poll must not replace a newer list
      setMessages(data.messages);
      setError(null);
      refreshUnread(); // reading the thread marks it read on the server
    } catch {
      if (seq === loadSeq.current) setError("Couldn't load messages.");
    }
  }, [request, query, refreshUnread]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    // Light polling while the chat is open.
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await request('/api/trades/messages', {
        method: 'POST',
        body: JSON.stringify({ to_user_id: userId, message: text, ...(listingId ? { listing_id: listingId } : {}) }),
      });
      // Only clear what was sent; keep anything typed in the meantime.
      setDraft((current) => (current.trim() === text ? '' : current));
      await load();
    } catch (e) {
      // Keep what they typed so nothing is lost.
      setError((e as Error).message || "Couldn't send. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={styles.empty}>No messages yet. Say hi.</Text>}
          renderItem={({ item: m }) => {
            const mine = String(m.from_user_id) === user?.userId;
            return (
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.text, mine && { color: '#04121f' }]}>{m.message}</Text>
                <Text style={[styles.time, mine && { color: 'rgba(4,18,31,0.6)' }]}>{timeAgo(m.created_at)}</Text>
              </View>
            );
          }}
        />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Message"
          placeholderTextColor={colors.text3}
          style={styles.input}
          multiline
          maxLength={1000}
        />
        <Pressable onPress={send} disabled={!draft.trim() || sending} accessibilityRole="button" style={({ pressed }) => [styles.send, (!draft.trim() || sending || pressed) && { opacity: 0.5 }]}>
          <Text style={styles.sendText}>{sending ? '…' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  empty: { color: colors.text3, fontSize: 14, textAlign: 'center' },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accent, borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.cardHi, borderBottomLeftRadius: 4 },
  text: { color: colors.text, fontSize: 16, lineHeight: 22 },
  time: { color: colors.text3, fontSize: 11 },
  error: { color: colors.danger, fontSize: 14, paddingHorizontal: 16, paddingBottom: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  send: { height: 44, paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#04121f', fontSize: 16, fontWeight: '700' },
});
