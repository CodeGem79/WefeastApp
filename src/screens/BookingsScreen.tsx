import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Alert,
  ActivityIndicator,
  SafeAreaView,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { formatDate, formatTime, formatPrice, type Booking } from '../lib/dinners';
import { Colors } from '../constants/theme';

export function BookingsScreen() {
  const navigation = useNavigation<any>();
  const { user, loading: authLoading } = useAuth();
  const { width } = useWindowDimensions();
  const isTablet = width >= 680;

  const [guestBookings, setGuestBookings] = useState<Booking[]>([]);
  const [hostedBookings, setHostedBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Loads both: (1) seats you booked as a diner, and (2) guests booked onto your hosted dinners
  const fetchBookings = useCallback(async () => {
    if (!user) {
      setGuestBookings([]);
      setHostedBookings([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      // 1. Dinners booked as a guest
      const { data: mySeats, error: guestErr } = await supabase
        .from('bookings')
        .select('*, dinners(*)')
        .eq('guest_id', user.id)
        .order('created_at', { ascending: false });

      if (guestErr) throw guestErr;
      setGuestBookings((mySeats ?? []) as Booking[]);

      // 2. Guests attending dinners where YOU are the host
      const { data: myGuests, error: hostErr } = await supabase
        .from('bookings')
        .select('*, dinners!inner(*)')
        .eq('dinners.host_id', user.id)
        .neq('guest_id', user.id)
        .order('created_at', { ascending: false });

      if (hostErr) throw hostErr;
      setHostedBookings((myGuests ?? []) as Booking[]);
    } catch (err: any) {
      console.error('Failed to load bookings:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      fetchBookings();
    }
  }, [authLoading, fetchBookings]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchBookings();
  }, [fetchBookings]);

  const performCancel = async (bookingId: string) => {
    const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
    if (error) {
      if (Platform.OS === 'web') {
        window.alert(`Error: ${error.message}`);
      } else {
        Alert.alert('Error', error.message);
      }
      return;
    }
    fetchBookings();
  };

  // Handles confirmation cleanly on both Web (window.confirm) and iOS/Android (Alert.alert)
  const cancelBooking = (bookingId: string) => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        'Are you sure you want to cancel this reservation?'
      );
      if (confirmed) performCancel(bookingId);
      return;
    }

    Alert.alert('Cancel Reservation', 'Are you sure you want to cancel this booking?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel',
        style: 'destructive',
        onPress: () => performCancel(bookingId),
      },
    ]);
  };

  // Guest booking card
  const renderGuestItem = ({ item }: { item: Booking }) => {
    const dinner = item.dinners;
    const statusLabel = (item.status || 'confirmed').toUpperCase();

    return (
      <View style={styles.bookingCard}>
        <View style={styles.bookingTopRow}>
          <Pressable
            style={styles.titlePressable}
            onPress={() => {
              if (dinner?.id) {
                navigation.navigate('dinner-detail', { dinnerId: dinner.id });
              }
            }}
          >
            <Text style={styles.dinnerTitle}>{dinner?.title ?? 'Dinner Feast'}</Text>
          </Pressable>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
        </View>

        {dinner && (
          <Text style={styles.bookingMeta}>
            {dinner.neighborhood} • {formatDate(dinner.starts_at)} •{' '}
            {formatTime(dinner.starts_at)}
          </Text>
        )}

        <Text style={styles.seatsCount}>
          {item.seats} {item.seats === 1 ? 'seat' : 'seats'}
          {dinner ? ` • Total: ${formatPrice(dinner.price_cents * item.seats)}` : ''}
        </Text>

        {item.note ? <Text style={styles.noteText}>Note: {item.note}</Text> : null}

        <View style={styles.cardActions}>
          {dinner?.id && (
            <Pressable
              style={styles.viewButton}
              onPress={() =>
                navigation.navigate('dinner-detail', { dinnerId: dinner.id })
              }
            >
              <Text style={styles.viewButtonText}>View Dinner →</Text>
            </Pressable>
          )}
          <Pressable
            style={styles.cancelButton}
            onPress={() => cancelBooking(item.id)}
          >
            <Text style={styles.cancelButtonText}>Cancel Seat</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const masthead = (
    <View style={styles.masthead}>
      <View style={styles.brandRow}>
        <Text style={styles.brandWordmark}>WeFeast!</Text>
        <View style={styles.brandDot} />
        <Text style={styles.brandTagline}>MY SEATS & GUESTS</Text>
      </View>
      <View style={styles.countPill}>
        <Text style={styles.countPillText}>
          {user ? `${guestBookings.length} BOOKED` : 'SIGNED OUT'}
        </Text>
      </View>
    </View>
  );

  // Loading state
  if (authLoading || loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading your seats…</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Signed-out state (no longer spins forever)
  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          {masthead}
          <View style={styles.heroSection}>
            <Text style={styles.badge}>04 / MY SEATS</Text>
            <Text style={[styles.title, isTablet && styles.titleWide]}>
              Where you’re eating next.
            </Text>
          </View>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Sign in to see your reservations</Text>
            <Text style={styles.emptySubtitle}>
              View upcoming tables you’ve booked and manage guests coming to your dinners.
            </Text>
            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.navigate('auth')}
            >
              <Text style={styles.primaryButtonText}>Sign In or Join</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <FlatList
        data={guestBookings}
        keyExtractor={(item) => item.id}
        renderItem={renderGuestItem}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
        ListHeaderComponent={
          <View>
            {masthead}
            <View style={styles.heroSection}>
              <Text style={styles.badge}>04 / MY SEATS</Text>
              <Text style={[styles.title, isTablet && styles.titleWide]}>
                Where you’re eating next.
              </Text>
              <Text style={styles.subtitle}>
                Your upcoming reservations as a diner, plus anyone booked onto your hosted tables.
              </Text>
            </View>
            <View style={styles.sectionBar}>
              <Text style={styles.sectionBarText}>
                YOUR RESERVATIONS ({guestBookings.length})
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No seats booked yet.</Text>
            <Text style={styles.emptySubtitle}>
              Browse upcoming home-cooked supper clubs and grab a seat.
            </Text>
            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.navigate('explore')}
            >
              <Text style={styles.primaryButtonText}>Find a table →</Text>
            </Pressable>
          </View>
        }
 ListFooterComponent={
          hostedBookings.length > 0 ? (
            <View style={styles.hostedSection}>
              <View style={styles.sectionBar}>
                <Text style={styles.sectionBarText}>
                  GUESTS COMING TO YOUR TABLE ({hostedBookings.length})
                </Text>
              </View>
              {hostedBookings.map((b) => (
                <View key={b.id} style={styles.bookingCard}>
                  <View style={styles.bookingTopRow}>
                    <Text style={styles.dinnerTitle}>
                      {b.guest_name ?? 'Guest'} • {b.seats}{' '}
                      {b.seats === 1 ? 'seat' : 'seats'}
                    </Text>
                    <View style={styles.statusBadge}>
                      <Text style={styles.statusText}>
                        {(b.status || 'confirmed').toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.bookingMeta}>{b.dinners?.title}</Text>
                  {b.note ? (
                    <Text style={styles.noteText}>Dietary note: {b.note}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: Colors.muted,
  },
  container: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'web' ? 24 : 12,
    paddingBottom: 48,
  },

  // Masthead
  masthead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandWordmark: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.foreground,
    letterSpacing: -0.4,
  },
  brandDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.primary,
  },
  brandTagline: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
  },
  countPill: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.primary,
  },

  // Hero
  heroSection: {
    paddingTop: 24,
    paddingBottom: 16,
  },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: Colors.primary,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 8,
    letterSpacing: -0.5,
  },
  titleWide: {
    fontSize: 36,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },

  // Section Bars
  sectionBar: {
    marginTop: 8,
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  sectionBarText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
  },

  // Cards
  bookingCard: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginBottom: 12,
    shadowColor: Colors.foreground,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  bookingTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titlePressable: {
    flex: 1,
  },
  dinnerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.foreground,
  },
  statusBadge: {
    backgroundColor: Colors.successLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: Colors.success,
  },
  bookingMeta: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
  },
  seatsCount: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.foreground,
    marginTop: 8,
  },
  noteText: {
    fontSize: 12,
    color: Colors.muted,
    fontStyle: 'italic',
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.raise,
  },
  viewButton: {
    paddingVertical: 6,
  },
  viewButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  cancelButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cancelButtonText: {
    fontSize: 12,
    color: Colors.destructive,
    fontWeight: '600',
  },

  // Empty & Signed-out Card
  emptyCard: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.foreground,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 360,
    lineHeight: 19,
  },
  primaryButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 6,
    marginTop: 16,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Hosted section
  hostedSection: {
    marginTop: 24,
  },
});