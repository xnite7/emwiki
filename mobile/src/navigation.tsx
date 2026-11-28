import { useEffect } from 'react';
import { Linking } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import type { Item } from './api';
import { onNotificationTap } from './push';
import { SITE, colors } from './theme';
import CatalogScreen from './screens/CatalogScreen';
import ItemScreen from './screens/ItemScreen';
import TradesScreen from './screens/TradesScreen';
import WishlistScreen from './screens/WishlistScreen';
import ScammersScreen from './screens/ScammersScreen';
import MoreScreen from './screens/MoreScreen';

export type RootStackParams = { Tabs: undefined; Item: { item: Item } };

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
      <Tabs.Screen name="More" component={MoreScreen} />
    </Tabs.Navigator>
  );
}

export default function Navigation() {
  // Tapping a push notification opens what it is about on the site.
  useEffect(() => onNotificationTap((link) => Linking.openURL(`${SITE}${link}`)), []);

  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.text, headerShadowVisible: false }}>
        <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Item" component={ItemScreen} options={({ route }) => ({ title: route.params.item.name, headerBackTitle: 'Back' })} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
