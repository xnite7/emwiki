import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { TradeItem, formatPrice, timeAgo } from '../api';
import { useAuth } from '../auth';
import { SITE, categoryColor, colors } from '../theme';
import type { RootStackParams } from '../navigation';

type Person = { user_id: string; username: string; display_name?: string; avatar_url?: string | null } | null;
type Note = { key: string; id: number; source: 'trade' | 'site'; title: string; message: string; link: string | null; read: number; at: number };
type Offer = {
  id: number;
  status: string;
  message: string | null;
  listing_title: string;
  listing_id: number;
  created_at: number;
  from_user_id: string;
  to_user_id: string;
  offered_items: TradeItem[] | null;
  from_user: Person;
  to_user: Person;
};
type Conversation = { other_user: NonNullable<Person>; listing_id: number | null; listing_title: string | null; last_message_at: number; unread_count: number };

const TABS = ['Notifications', 'Offers', 'Messages'] as const;
type Tab = (typeof TABS)[number];

// Trade notifications store milliseconds, site notifications store seconds.
const toMs = (t: number) => (t < 1e12 ? t * 1000 : t);

function confirm(title: string, message: string, action: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    onYes();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: action, onPress: onYes }]);
}

export default function InboxScreen({ navigation, route }: NativeStackScreenProps<RootStackParams, 'Inbox'>) {
  const { user, request, refreshUnread } = useAuth();
  const [tab, setTab] = useState<Tab>(route.params?.tab ?? 'Notifications');
  const [notes, setNotes] = useState<Note[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [chats, setChats] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      if (tab === 'Notifications') {
        const [trade, site] = await Promise.all([
          request<{ notifications: any[] }>('/api/trades/notifications?limit=50'),
          request<{ notifications: any[] }>('/api/notifications?limit=50').catch(() => ({ notifications: [] })),
        ]);
        const map = (source: Note['source']) => (n: any): Note => ({
          key: `${source}-${n.id}`,
          id: n.id,
          source,
          title: n.title ?? '',
          message: n.message ?? '',
          link: n.link ?? null,
          read: n.read ?? 0,
          at: toMs(Number(n.created_at) || 0),
        });
        setNotes([...trade.notifications.map(map('trade')), ...site.notifications.map(map('site'))].sort((a, b) => b.at - a.at));
      } else if (tab === 'Offers') {
        setOffers((await request<{ offers: Offer[] }>('/api/trades/offers')).offers);
      } else {
        setChats((await request<{ conversations: Conversation[] }>('/api/trades/messages/conversations')).conversations);
      }
      setError(null);
    } catch {
      setError("Couldn't load this. Pull down to try again.");
    }
  }, [tab, user, request]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Coming back from a chat: refresh unread dots.
  useEffect(() => navigation.addListener('focus', () => void load().then(refreshUnread)), [navigation, load, refreshUnread]);

  const markAllRead = async () => {
    const before = notes;
    setNotes((list) => list.map((n) => ({ ...n, read: 1 })));
    const done = async (source: Note['source'], path: string) => {
      try {
        await request(path, { method: 'POST' });
        return null;
      } catch {
        return source;
      }
    };
    const failed = (await Promise.all([done('trade', '/api/trades/notifications/read-all'), done('site', '/api/notifications/read-all')])).filter(Boolean);
    if (failed.length) {
      // Put the dots back for whichever half didn't save, so it can be retried.
      const unreadBefore = new Set(before.filter((n) => !n.read && failed.includes(n.source)).map((n) => n.key));
      setNotes((list) => list.map((n) => (unreadBefore.has(n.key) ? { ...n, read: 0 } : n)));
      setError("Couldn't mark everything as read. Try again.");
    }
    refreshUnread();
  };

  const openNote = (n: Note) => {
    if (!n.read) {
      setNotes((list) => list.map((x) => (x.key === n.key ? { ...x, read: 1 } : x)));
      request(`${n.source === 'trade' ? '/api/trades/notifications' : '/api/notifications'}/${n.id}/read`, { method: 'POST' })
        .catch(() => setNotes((list) => list.map((x) => (x.key === n.key ? { ...x, read: 0 } : x))))
        .then(refreshUnread);
    }
    if (n.link?.startsWith('/')) Linking.openURL(`${SITE}${n.link}`);
  };

  const act = (offer: Offer, action: 'accept' | 'reject' | 'cancel') => {
    const labels = { accept: 'Accept', reject: 'Decline', cancel: 'Cancel offer' } as const;
    const who = offer.from_user?.username ?? 'this trader';
    const text = {
      accept: `Accept ${who}'s offer on "${offer.listing_title}"? This closes your listing.`,
      reject: `Decline ${who}'s offer?`,
      cancel: `Cancel your offer on "${offer.listing_title}"?`,
    }[action];
    confirm(labels[action], text, labels[action], async () => {
      setActing(offer.id);
      try {
        await request(`/api/trades/offers/${offer.id}/${action}`, { method: 'POST' });
        await load();
      } catch (e) {
        setError((e as Error).message || "That didn't go through. Try again.");
      } finally {
        setActing(null);
      }
    });
  };

  const refresh = (
    <RefreshControl
      refreshing={refreshing}
      tintColor={colors.accent}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    />
  );
  const empty = (text: string) => <Text style={styles.empty}>{error ? '' : text}</Text>;
  const listStyle = { padding: 16, gap: 10, paddingBottom: 32 };

  return (
    <View style={styles.screen}>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={[styles.tab, tab === t && styles.tabOn]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={styles.notice}>{error}</Text> : null}

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : tab === 'Notifications' ? (
        <FlatList
          data={notes}
          keyExtractor={(n) => n.key}
          contentContainerStyle={listStyle}
          refreshControl={refresh}
          ListHeaderComponent={
            notes.some((n) => !n.read) ? (
              <Pressable onPress={markAllRead} style={styles.markAll}>
                <Text style={styles.markAllText}>Mark all as read</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={empty('No notifications yet. Trade offers, messages and replies show up here.')}
          renderItem={({ item: n }) => (
            <Pressable onPress={() => openNote(n)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
              <View style={styles.rowTop}>
                {!n.read ? <View style={styles.dot} /> : null}
                <Text style={styles.cardTitle} numberOfLines={1}>{n.title}</Text>
                <Text style={styles.when}>{timeAgo(n.at)}</Text>
              </View>
              <Text style={styles.cardBody}>{n.message}</Text>
            </Pressable>
          )}
        />
      ) : tab === 'Offers' ? (
        <FlatList
          data={offers}
          keyExtractor={(o) => String(o.id)}
          contentContainerStyle={listStyle}
          refreshControl={refresh}
          ListEmptyComponent={empty('No offers yet. Offers you send and receive show up here.')}
          renderItem={({ item: o }) => {
            const mine = String(o.from_user_id) === user?.userId;
            const other = mine ? o.to_user : o.from_user;
            const pending = o.status === 'pending';
            return (
              <View style={styles.card}>
                <View style={styles.rowTop}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {mine ? `You → ${other?.username ?? 'trader'}` : `${other?.username ?? 'Trader'} → you`}
                  </Text>
                  <Text style={[styles.status, pending && { color: colors.gold }]}>{o.status}</Text>
                </View>
                <Text style={styles.when} numberOfLines={1}>On “{o.listing_title}” · {timeAgo(o.created_at)}</Text>
                <View style={styles.items}>
                  {(o.offered_items ?? []).slice(0, 8).map((it, i) =>
                    it.type === 'robux' ? (
                      <View key={i} style={styles.robux}>
                        <Text style={styles.robuxText}>R$ {formatPrice(it.amount ?? it.robux_amount ?? 0)}</Text>
                      </View>
                    ) : (
                      <View key={i} style={[styles.thumb, { backgroundColor: categoryColor[it.category ?? ''] ?? colors.cardHi }]}>
                        {it.item_image ? <Image source={{ uri: it.item_image }} style={{ width: 32, height: 32 }} contentFit="contain" /> : <Text style={styles.thumbText} numberOfLines={2}>{it.item_name}</Text>}
                      </View>
                    ),
                  )}
                </View>
                {o.message ? <Text style={styles.cardBody}>“{o.message}”</Text> : null}
                {pending ? (
                  <View style={styles.actions}>
                    {mine ? (
                      <Btn label="Cancel offer" disabled={acting === o.id} onPress={() => act(o, 'cancel')} />
                    ) : (
                      <>
                        <Btn label="Accept" primary disabled={acting === o.id} onPress={() => act(o, 'accept')} />
                        <Btn label="Decline" disabled={acting === o.id} onPress={() => act(o, 'reject')} />
                      </>
                    )}
                    {other ? <Btn label="Message" disabled={false} onPress={() => navigation.navigate('Chat', { userId: String(other.user_id), username: other.username, listingId: o.listing_id })} /> : null}
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={chats}
          keyExtractor={(c) => `${c.other_user.user_id}-${c.listing_id}`}
          contentContainerStyle={listStyle}
          refreshControl={refresh}
          ListEmptyComponent={empty('No messages yet.')}
          renderItem={({ item: c }) => (
            <Pressable
              onPress={() => navigation.navigate('Chat', { userId: String(c.other_user.user_id), username: c.other_user.username, listingId: c.listing_id ?? undefined })}
              style={({ pressed }) => [styles.card, styles.chatRow, pressed && { opacity: 0.85 }]}
            >
              {c.other_user.avatar_url ? <Image source={{ uri: c.other_user.avatar_url }} style={styles.avatar} /> : <View style={styles.avatar} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>{c.other_user.username}</Text>
                <Text style={styles.when} numberOfLines={1}>{c.listing_title ? `About “${c.listing_title}” · ` : ''}{timeAgo(c.last_message_at)}</Text>
              </View>
              {c.unread_count > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{c.unread_count}</Text>
                </View>
              ) : null}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

function Btn({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [styles.btn, primary && styles.btnPrimary, (pressed || disabled) && { opacity: 0.6 }]}>
      <Text style={[styles.btnText, primary && { color: '#04121f' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  tab: { flex: 1, height: 36, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.text, borderColor: colors.text },
  tabText: { color: colors.text2, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: '#000' },
  notice: { color: colors.danger, fontSize: 14, paddingHorizontal: 16, paddingTop: 10 },
  empty: { color: colors.text3, fontSize: 14, textAlign: 'center', marginTop: 48, paddingHorizontal: 32, lineHeight: 20 },
  markAll: { alignSelf: 'flex-end', paddingVertical: 4 },
  markAllText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700', flex: 1 },
  cardBody: { color: colors.text2, fontSize: 14, lineHeight: 20 },
  when: { color: colors.text3, fontSize: 12 },
  status: { color: colors.text3, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  thumb: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbText: { color: '#fff', fontSize: 9, fontWeight: '700', textAlign: 'center', padding: 2 },
  robux: { height: 42, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardHi },
  robuxText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  btn: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardHi, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cardHi },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#04121f', fontSize: 12, fontWeight: '800' },
});
