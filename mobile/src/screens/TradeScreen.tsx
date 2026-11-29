import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Item, TradeItem, formatPrice, loadItems, timeAgo } from '../api';
import { useAuth } from '../auth';
import { SITE, categoryColor, colors } from '../theme';
import type { RootStackParams } from '../navigation';

const MAX_ITEMS = 12;
const MAX_ROBUX = 10_000_000;

export default function TradeScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Trade'>) {
  const { listing } = route.params;
  const { user, signIn, request } = useAuth();
  const owner = listing.user ?? {};
  const mine = user?.userId === String(listing.user_id);

  const [composing, setComposing] = useState(false);
  const [catalog, setCatalog] = useState<Item[]>([]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Item[]>([]);
  const [robux, setRobux] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (composing && !catalog.length) loadItems(setCatalog).then((r) => setCatalog(r.items)).catch(() => setNote("Couldn't load the catalog. Check your connection."));
  }, [composing, catalog.length]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const chosen = new Set(picked.map((p) => p.id));
    return catalog.filter((i) => !i.removed && i.tradable && !chosen.has(i.id) && i.name.toLowerCase().includes(q)).slice(0, 8);
  }, [catalog, query, picked]);

  const robuxAmount = Math.min(MAX_ROBUX, Math.max(0, parseInt(robux.replace(/\D/g, ''), 10) || 0));
  const canSend = (picked.length > 0 || robuxAmount > 0) && !busy;

  const start = async () => {
    setNote(null);
    if (!user) {
      const error = await signIn();
      if (error) setNote(error);
      return;
    }
    setComposing(true);
  };

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    setNote(null);
    const offered_items: TradeItem[] = [
      ...picked.map((i) => ({ type: 'game-item', item_name: i.name, item_image: i.img ?? undefined, category: i.category })),
      ...(robuxAmount > 0 ? [{ type: 'robux', amount: robuxAmount }] : []),
    ];
    try {
      await request('/api/trades/offers', {
        method: 'POST',
        body: JSON.stringify({ listing_id: listing.id, offered_items, message: message.trim() || undefined }),
      });
      setSent(true);
      setComposing(false);
    } catch (e) {
      // Keep everything they picked so they can retry.
      setNote((e as Error).message || "Couldn't send the offer. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={88}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={styles.who}>
          {owner.avatar_url ? <Image source={{ uri: owner.avatar_url }} style={styles.avatar} /> : <View style={styles.avatar} />}
          <View style={{ flex: 1 }}>
            <Text style={styles.user} numberOfLines={1}>{owner.username ?? 'Trader'}</Text>
            <Text style={styles.when}>Posted {timeAgo(listing.created_at)}</Text>
          </View>
        </View>

        <Side label="Offering" items={listing.offering_items} tint={colors.brand} />
        <Side label="Looking for" items={listing.seeking_items} tint={colors.gold} />
        {listing.description ? <Text style={styles.desc}>{listing.description}</Text> : null}

        {sent ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Offer sent</Text>
            <Text style={styles.desc}>{owner.username ?? 'The trader'} gets a notification. You'll find it under Inbox → Offers.</Text>
            <Btn label="Open inbox" onPress={() => navigation.navigate('Inbox', { tab: 'Offers' })} />
          </View>
        ) : composing ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Your offer</Text>
            {picked.length ? (
              <View style={styles.items}>
                {picked.map((i) => (
                  <Pressable key={i.id} onPress={() => setPicked((p) => p.filter((x) => x.id !== i.id))} accessibilityLabel={`Remove ${i.name}`} style={[styles.thumb, { backgroundColor: categoryColor[i.category] ?? colors.cardHi }]}>
                    {i.img ? <Image source={{ uri: i.img }} style={{ width: 36, height: 36 }} contentFit="contain" /> : <Text style={styles.thumbText} numberOfLines={2}>{i.name}</Text>}
                    <View style={styles.remove}><Text style={styles.removeText}>×</Text></View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={picked.length >= MAX_ITEMS ? `Up to ${MAX_ITEMS} items` : 'Search an item to add'}
              editable={picked.length < MAX_ITEMS}
              placeholderTextColor={colors.text3}
              style={styles.input}
              autoCorrect={false}
            />
            {matches.map((i) => (
              <Pressable
                key={i.id}
                onPress={() => {
                  setPicked((p) => [...p, i]);
                  setQuery('');
                }}
                style={({ pressed }) => [styles.match, pressed && { backgroundColor: colors.cardHi }]}
              >
                <View style={[styles.matchArt, { backgroundColor: categoryColor[i.category] ?? colors.cardHi }]}>
                  {i.img ? <Image source={{ uri: i.img }} style={{ width: 26, height: 26 }} contentFit="contain" /> : null}
                </View>
                <Text style={styles.matchName} numberOfLines={1}>{i.name}</Text>
                <Text style={styles.matchPrice}>{formatPrice(i.price)}</Text>
              </Pressable>
            ))}
            <TextInput
              value={robux}
              onChangeText={(t) => {
                // Show exactly what will be sent: digits only, capped.
                const n = parseInt(t.replace(/\D/g, ''), 10);
                setRobux(Number.isFinite(n) && n > 0 ? String(Math.min(MAX_ROBUX, n)) : '');
              }}
              placeholder="Robux to add (optional)"
              placeholderTextColor={colors.text3}
              keyboardType="number-pad"
              style={styles.input}
            />
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Message (optional)"
              placeholderTextColor={colors.text3}
              style={[styles.input, { minHeight: 72, textAlignVertical: 'top', paddingTop: 10 }]}
              multiline
              maxLength={500}
            />
            {note ? <Text style={styles.error}>{note}</Text> : null}
            <Btn label={busy ? 'Sending…' : 'Send offer'} primary disabled={!canSend} onPress={send} />
            <Btn label="Cancel" disabled={busy} onPress={() => setComposing(false)} />
          </View>
        ) : (
          <>
            {note ? <Text style={styles.error}>{note}</Text> : null}
            {mine ? (
              <Text style={styles.desc}>This is your listing. Offers on it show up under Inbox → Offers.</Text>
            ) : (
              <>
                <Btn label={user ? 'Make an offer' : 'Sign in to make an offer'} primary onPress={start} />
                {user ? (
                  <Btn label={`Message ${owner.username ?? 'trader'}`} onPress={() => navigation.navigate('Chat', { userId: String(listing.user_id), username: owner.username ?? 'Trader', listingId: listing.id })} />
                ) : null}
              </>
            )}
            <Btn label="Open on emwiki.net" onPress={() => Linking.openURL(`${SITE}/trading?trade=${listing.id}`)} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Side({ label, items, tint }: { label: string; items: TradeItem[]; tint: string }) {
  const list = items ?? [];
  return (
    <View style={styles.card}>
      <Text style={[styles.side, { color: tint }]}>{label}</Text>
      {list.length === 0 ? (
        <Text style={styles.open}>Open to offers</Text>
      ) : (
        list.map((it, i) =>
          it.type === 'robux' ? (
            <View key={i} style={styles.line}>
              <View style={[styles.lineArt, { backgroundColor: colors.cardHi }]}><Text style={styles.rs}>R$</Text></View>
              <Text style={styles.lineName}>{formatPrice(it.amount ?? it.robux_amount ?? 0)} Robux</Text>
            </View>
          ) : (
            <View key={i} style={styles.line}>
              <View style={[styles.lineArt, { backgroundColor: categoryColor[it.category ?? ''] ?? colors.cardHi }]}>
                {it.item_image ? <Image source={{ uri: it.item_image }} style={{ width: 30, height: 30 }} contentFit="contain" /> : null}
              </View>
              <Text style={styles.lineName} numberOfLines={1}>{it.item_name ?? 'Item'}</Text>
            </View>
          ),
        )
      )}
    </View>
  );
}

function Btn({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [styles.btn, primary && styles.btnPrimary, (pressed || disabled) && { opacity: 0.55 }]}>
      <Text style={[styles.btnText, primary && { color: '#04121f' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.cardHi },
  user: { color: colors.text, fontSize: 20, fontWeight: '800' },
  when: { color: colors.text3, fontSize: 12 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  side: { fontSize: 12, fontWeight: '700' },
  open: { color: colors.text2, fontSize: 14, fontStyle: 'italic' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineArt: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  lineName: { color: colors.text, fontSize: 16, flex: 1 },
  rs: { color: colors.text, fontSize: 12, fontWeight: '800' },
  desc: { color: colors.text2, fontSize: 14, lineHeight: 20 },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: '#fff', fontSize: 9, fontWeight: '700', textAlign: 'center', padding: 2 },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: '#000', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 15 },
  input: { minHeight: 44, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12, paddingVertical: 0, fontSize: 16 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  matchArt: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  matchName: { color: colors.text, fontSize: 14, flex: 1 },
  matchPrice: { color: colors.text3, fontSize: 12, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
  btn: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
