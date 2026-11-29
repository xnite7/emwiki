import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Listing, loadListings, loadScammers, timeAgo } from '../api';
import { useAuth } from '../auth';
import { TradeThumbs } from '../components/TradeThumbs';
import { SITE, colors } from '../theme';
import type { RootStackParams } from '../navigation';

type Profile = {
  user: { userId: string | number; username: string; displayName?: string; avatarUrl?: string | null; createdAt?: number };
  stats?: { total_trades?: number; successful_trades?: number; average_rating?: number; total_reviews?: number } | null;
  reviews?: { id: number; rating: number; comment?: string | null; reviewer_username?: string; created_at?: number }[];
};

export default function ProfileScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Profile'>) {
  const { userId, username } = route.params;
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  // null until the first successful load, so "none" is only said once we know
  const [listings, setListings] = useState<Listing[] | null>(null);
  // null = not known (still loading, or the check failed)
  const [flagged, setFlagged] = useState<boolean | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [listingsFailed, setListingsFailed] = useState(false);
  const seq = useRef(0); // only the newest load may update the screen
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMe = user?.userId === String(userId);

  const load = useCallback(async () => {
    const run = ++seq.current;
    try {
      const res = await fetch(`${SITE}/api/profile/${encodeURIComponent(userId)}`, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Profile;
      if (run !== seq.current) return;
      setProfile(data);
      setError(null);
    } catch {
      if (run === seq.current) setError("Couldn't load this profile. Pull down to try again.");
    }
    // Extras load on their own; a failure is shown as "couldn't check", never as "none".
    loadListings(0, 10, String(userId))
      .then((list) => {
        if (run !== seq.current) return;
        setListings(list);
        setListingsFailed(false);
      })
      .catch(() => {
        if (run === seq.current) setListingsFailed(true);
      });
    loadScammers()
      .then((list) => {
        if (run !== seq.current) return;
        setFlagged(list.some((s) => String(s.user_id) === String(userId)));
        setCheckFailed(false);
      })
      .catch(() => {
        if (run === seq.current) setCheckFailed(true);
      });
  }, [userId]);

  // Reload whenever the screen comes back into view (e.g. after closing a trade).
  useFocusEffect(
    useCallback(() => {
      load().finally(() => setLoading(false));
    }, [load]),
  );

  const u = profile?.user;
  const stats = profile?.stats ?? {};
  const rating = Number(stats.average_rating) || 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.accent}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.who}>
        {u?.avatarUrl ? <Image source={{ uri: u.avatarUrl }} style={styles.avatar} /> : <View style={styles.avatar} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{u?.displayName || u?.username || username}</Text>
          <Text style={styles.handle} numberOfLines={1}>@{u?.username ?? username}</Text>
        </View>
      </View>

      {flagged ? (
        <View style={styles.warning}>
          <Text style={styles.warningTitle}>On the scammers list</Text>
          <Text style={styles.warningBody}>This player has been reported for scamming. Check the Scammers tab before trading with them.</Text>
        </View>
      ) : null}

      {checkFailed && !flagged ? (
        <Text style={styles.error}>Couldn't check the scammers list for this player. Pull down to try again.</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
      ) : profile ? (
        <>
          <View style={styles.stats}>
            <Stat label="Trades" value={String(stats.total_trades ?? 0)} />
            <Stat label="Rating" value={rating > 0 ? `${rating.toFixed(1)} / 5` : 'None yet'} />
            <Stat label="Reviews" value={String(stats.total_reviews ?? 0)} />
          </View>

          {!isMe && user ? (
            <Btn label={`Message ${u?.username ?? username}`} primary onPress={() => navigation.navigate('Chat', { userId: String(userId), username: u?.username ?? username })} />
          ) : null}

          <Text style={styles.section}>{isMe ? 'Your active trades' : 'Active trades'}</Text>
          {listings === null && !listingsFailed ? (
            <Text style={styles.muted}>Loading trades…</Text>
          ) : listings === null || (listingsFailed && listings.length === 0) ? (
            <Text style={styles.error}>Couldn't load trades. Pull down to try again.</Text>
          ) : listings.length === 0 ? (
            <Text style={styles.muted}>{isMe ? 'You have no active trades.' : 'No active trades right now.'}</Text>
          ) : (
            listings.map((l) => (
              <Pressable key={l.id} onPress={() => navigation.navigate('Trade', { listing: l })} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
                <TradeThumbs items={l.offering_items} max={6} size={40} />
                <Text style={styles.muted}>Posted {timeAgo(l.created_at)}</Text>
              </Pressable>
            ))
          )}

          {profile.reviews?.length ? (
            <>
              <Text style={styles.section}>Reviews</Text>
              {profile.reviews.slice(0, 10).map((r) => (
                <View key={r.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{'★'.repeat(Math.max(0, Math.min(5, r.rating)))}{'☆'.repeat(Math.max(0, 5 - r.rating))}{r.reviewer_username ? `  ${r.reviewer_username}` : ''}</Text>
                  {r.comment ? <Text style={styles.body}>{r.comment}</Text> : null}
                </View>
              ))}
            </>
          ) : null}

          <Btn label="Open full profile on emwiki.net" onPress={() => Linking.openURL(`${SITE}/profile/${userId}`)} />
        </>
      ) : null}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Btn({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.btn, primary && styles.btnPrimary, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.btnText, primary && { color: '#04121f' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.cardHi },
  name: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  handle: { color: colors.text3, fontSize: 14 },
  warning: { backgroundColor: 'rgba(255,90,90,0.12)', borderColor: colors.danger, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  warningTitle: { color: colors.danger, fontSize: 16, fontWeight: '800' },
  warningBody: { color: colors.text, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { color: colors.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: colors.text3, fontSize: 12, marginTop: 2 },
  section: { color: colors.text2, fontSize: 14, fontWeight: '700', marginTop: 6 },
  muted: { color: colors.text3, fontSize: 14 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 },
  cardTitle: { color: colors.gold, fontSize: 14, fontWeight: '700' },
  body: { color: colors.text2, fontSize: 14, lineHeight: 20 },
  btn: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
