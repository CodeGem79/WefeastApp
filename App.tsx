import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ExploreScreen } from './src/screens/ExploreScreen';
import { DinnerDetailScreen } from './src/screens/DinnerDetailScreen';
import { HostDinnerScreen } from './src/screens/HostDinnerScreen';
import { BookingsScreen } from './src/screens/BookingsScreen';
import { AccountScreen } from './src/screens/AccountScreen';
import { HostProfileScreen } from './src/screens/HostProfileScreen';

import { AuthScreen } from './src/screens/AuthScreen';
import { Colors } from './src/constants/theme';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

// 1. Top-Level Overview:
// HomeTabs defines the persistent bottom navigation bar containing
// the primary discovery, hosting, and booking management views.
function HomeTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.card,
          borderTopColor: Colors.border,
        },
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.muted,
      }}
    >
      <Tab.Screen
        name="explore"
        component={ExploreScreen}
        options={{ title: 'Find a Table' }}
      />
      <Tab.Screen
        name="host"
        component={HostDinnerScreen}
        options={{ title: 'Host Feast' }}
      />
      <Tab.Screen
        name="bookings"
        component={BookingsScreen}
        options={{ title: 'My Seats' }}
      />
      <Tab.Screen
        name="account"
        component={AccountScreen}
        options={{ title: 'Account' }}
      />
      <Tab.Screen
        name="Meet your Host"
        component={HostProfileScreen}
        options={{ title: 'Meet Your Host' }}
      />
    </Tab.Navigator>
  );
}

// 2. Root Navigation Container:
// Hosts the root Stack navigator. Screens pushed on top of the tab bar
// (such as full-screen feast detail and authentication) sit here.
export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.foreground,
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen
          name="main-tabs"
          component={HomeTabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="dinner-detail"
          component={DinnerDetailScreen}
          options={{ title: 'Feast Overview' }}
        />
        <Stack.Screen
          name="auth"
          component={AuthScreen}
          options={{ title: 'Sign In' }}
        />
        <Stack.Screen
  name="host-profile"
  component={HostProfileScreen}
  options={{ title: 'Host Profile' }}
/>
      </Stack.Navigator>
    </NavigationContainer>
  );
}