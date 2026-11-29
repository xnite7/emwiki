import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { TradeItem, formatPrice, timeAgo } from '../api';
import { ItemPicker, Picked, canEditInApp, emptyPick, pickCount, toTradeItems } from '../components/ItemPicker';
import { useAuth } from '../auth';
import { confirm } from '../confirm';
import { signals } from '../events';
import { SITE, categoryColor, colors } from '../theme';
import type { RootStackParams } from '../navigation';

export default function TradeScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Trade'>) {
  const { listing } = route.params;
  const { user, signIn, request } = useAuth();
  const owner = listing.user ?? {};
  const mine = user?.userId === String(listing.user_id);

  const [composing, setComposing] = useState(false);
  const [pick, setPick] = useState<Picked>(emptyPick);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const canSend = pickCount(pick) > 0 && !busy;

  const close = () => {
    if (busy) return;
    confirm('Close this trade?', "It comes off the trades list and people can't send offers on it anymore.", 'Close trade', async () => {
      setBusy(true);
      setNote(null);
      try {
        await request(`/api/trades/listings/${listing.id}`, { method: 'DELETE' });
        signals.tradePosted = true; // Trades tab reloads "Mine" when we land back on it
        navigation.goBack();
      } catch (e) {
        setNote((e as Error).message || "Couldn't close the trade. Try again.");
        setBusy(false);
      }
    });
  };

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
    const offered_items = toTradeItems(pick);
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${owner.username ?? 'trader'}'s profile`}
          onPress={() => navigation.navigate('Profile', { userId: String(listing.user_id), username: owner.username ?? 'Trader' })}
          style={({ pressed }) => [styles.who, pressed && { opacity: 0.6 }]}
        >
          {owner.avatar_url ? <Image source={{ uri: owner.avatar_url }} style={styles.avatar} /> : <View style={styles.avatar} />}
          <View style={{ flex: 1 }}>
            <Text style={styles.user} numberOfLines={1}>{owner.username ?? 'Trader'}</Text>
            <Text style={styles.when}>Posted {timeAgo(listing.created_at)} · View profile ›</Text>
          </View>
        </Pressable>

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
            <ItemPicker value={pick} onChange={setPick} robuxLabel="Robux to add (optional)" />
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
              <>
                <Text style={styles.desc}>This is your listing. Offers on it show up under Inbox → Offers.</Text>
                <Btn label="See offers" primary onPress={() => navigation.navigate('Inbox', { tab: 'Offers' })} />
                <Btn
                  label="Edit trade"
                  disabled={busy}
                  onPress={() =>
                    canEditInApp(listing.offering_items) && canEditInApp(listing.seeking_items)
                      ? navigation.navigate('NewTrade', { listing })
                      : Linking.openURL(`${SITE}/trading?trade=${listing.id}`) // has items from other games: edit on the site
                  }
                />
                <Btn label={busy ? 'Closing…' : 'Close this trade'} disabled={busy} onPress={close} />
              </>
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
                {it.item_image ? <Image source={{ uri: it.item_image }} style={{ width: 30, height: 30 }} contentFit="contain" /> : <Text style={styles.rs}>{it.category === 'titles' ? 'Aa' : '?'}</Text>}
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
