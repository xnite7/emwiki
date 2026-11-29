import { useEffect } from 'react';
import { Linking } from 'react-native';
import { NavigationContainer, DarkTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import type { Item, Listing } from './api';
import { onNotificationTap } from './push';
import { SITE, colors } from './theme';
import CatalogScreen from './screens/CatalogScreen';
import ItemScreen from './screens/ItemScreen';
import TradesScreen from './screens/TradesScreen';
import WishlistScreen from './screens/WishlistScreen';
import ScammersScreen from './screens/ScammersScreen';
import MoreScreen from './screens/MoreScreen';
import TradeScreen from './screens/TradeScreen';
import NewTradeScreen from './screens/NewTradeScreen';
import InboxScreen from './screens/InboxScreen';
import ChatScreen from './screens/ChatScreen';
import ProfileScreen from './screens/ProfileScreen';
import { useAuth } from './auth';

export type RootStackParams = {
  Tabs: undefined;
  Item: { item: Item };
  Trade: { listing: Listing };
  NewTrade: { listing?: Listing } | undefined;
  Inbox: { tab?: 'Notifications' | 'Offers' | 'Messages' } | undefined;
  Chat: { userId: string; username: string; listingId?: number };
  Profile: { userId: string; username: string };
};

const navigationRef = createNavigationContainerRef<RootStackParams>();

const Stack = createNativeStackNavigator<RootStackParams>();
const Tabs = createBottomTabNavigator();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, border: colors.border, text: colors.text, primary: colors.accent },
};

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Browse: 'grid',
  Trades: 'swap-horizontal',
  Wishlist: 'star',
  Scammers: 'shield-checkmark',
  More: 'ellipsis-horizontal',
};

function TabsScreen() {
  const { unread } = useAuth();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.text3,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarIcon: ({ color, size }) => <Ionicons name={ICONS[route.name]} size={size} color={color} />,
      })}
    >
      <Tabs.Screen name="Browse" component={CatalogScreen} />
      <Tabs.Screen name="Trades" component={TradesScreen} />
      <Tabs.Screen name="Wishlist" component={WishlistScreen} />
      <Tabs.Screen name="Scammers" component={ScammersScreen} />
      <Tabs.Screen name="More" component={MoreScreen} options={{ tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined }} />
    </Tabs.Navigator>
  );
}

export default function Navigation() {
  const { user } = useAuth();

  // Tapping a push notification opens the inbox (or the site link when signed out).
  useEffect(
    () =>
      onNotificationTap((link) => {
        if (user && navigationRef.isReady()) navigationRef.navigate('Inbox', undefined);
        else Linking.openURL(`${SITE}${link}`);
      }),
    [user],
  );

  return (
    <NavigationContainer theme={theme} ref={navigationRef}>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.text, headerShadowVisible: false }}>
        <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Item" component={ItemScreen} options={({ route }) => ({ title: route.params.item.name, headerBackTitle: 'Back' })} />
        <Stack.Screen name="Trade" component={TradeScreen} options={{ title: 'Trade', headerBackTitle: 'Trades' }} />
        <Stack.Screen name="NewTrade" component={NewTradeScreen} options={({ route }) => ({ title: route.params?.listing ? 'Edit trade' : 'New trade', headerBackTitle: 'Back' })} />
        <Stack.Screen name="Inbox" component={InboxScreen} options={{ title: 'Inbox', headerBackTitle: 'Back' }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={({ route }) => ({ title: route.params.username, headerBackTitle: 'Inbox' })} />
        <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile', headerBackTitle: 'Back' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
