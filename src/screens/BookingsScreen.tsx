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
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { formatDate, formatTime, formatPrice, type Booking } from '../lib/dinners';
import { Colors } from '../constants/themes';

export function BookingsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [guestBookings, setGuestBookings] = useState<Booking[]>([]);
  const [hostedBookings, setHostedBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchBookings = useCallback(async () => {
    if (!user) return;
    try {
      // Dinners booked as a guest
      const { data: mySeats, error: guestErr } = await supabase
        .from('bookings')
        .select('*, dinners(*)')
        .eq('guest_id', user.id)
        .order('created_at', { ascending: false });

      if (guestErr) throw guestErr;
      setGuestBookings(mySeats as Booking[]);

      // Guests attending my hosted dinners
      const { data: myGuests, error: hostErr } = await supabase
        .from('bookings')
        .select('*, dinners!inner(*)')
        .neq('guest_id', user.id)
        .order('created_at', { ascending: false });

      if (hostErr) throw hostErr;
      setHostedBookings(myGuests as Booking[]);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const cancelBooking = async (bookingId: string) => {
    Alert.alert('Cancel Reservation', 'Are you sure you want to cancel this booking?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
          if (error) {
            Alert.alert('Error', error.message);
          } else {
            fetchBookings();
          }
        },
      },
    ]);
  };

  const renderGuestItem = ({ item }: { item: Booking }) => (
    <View style={styles.bookingCard}>
      <View style={styles.bookingTopRow}>
        <Text style={styles.dinnerTitle}>{item.dinners?.title ?? 'Dinner Feast'}</Text>
        <View style={styles.statusBadge}>
          <Text style={styles.statusText}>CONFIRMED</Text>
        </View>
      </View>

      <Text style={styles.bookingMeta}>
        {item.dinners ? `${item.dinners.neighborhood} • ${formatDate(item.dinners.starts_at)} • ${formatTime(item.dinners.starts_at)}` : ''}
      </Text>

      <Text style={styles.seatsCount}>
        {item.seats} {item.seats === 1 ? 'seat' : 'seats'}
        {item.dinners ? ` • Total: ${formatPrice(item.dinners.price_cents * item.seats)}` : ''}
      </Text>

      {item.note ? <Text style={styles.noteText}>Note: {item.note}</Text> : null}

      <Pressable style={styles.cancelButton} onPress={() => cancelBooking(item.id)}>
        <Text style={styles.cancelButtonText}>Cancel Seat</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : (
        <FlatList
          data={guestBookings}
          keyExtractor={(item) => item.id}
          renderItem={renderGuestItem}
          contentContainerStyle={styles.container}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.badge}>04 / MY SEATS</Text>
              <Text style={styles.title}>Where you're eating next.</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No seats booked yet.</Text>
              <Pressable onPress={() => navigation.navigate('explore')}>
                <Text style={styles.exploreLink}>Find a table →</Text>
              </Pressable>
            </View>
          }
          ListFooterComponent={
            hostedBookings.length > 0 ? (
              <View style={styles.hostedSection}>
                <Text style={styles.hostedSectionTitle}>Guests Coming to Your Table</Text>
                {hostedBookings.map((b) => (
                  <View key={b.id} style={styles.bookingCard}>
                    <Text style={styles.dinnerTitle}>{b.guest_name ?? 'Guest'} ({b.seats} seats)</Text>
                    <Text style={styles.bookingMeta}>{b.dinners?.title}</Text>
                    {b.note ? <Text style={styles.noteText}>Dietary note: {b.note}</Text> : null}
                  </View>
                ))}
              </View>
            ) : null
          }
        />
      )}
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
  },
  container: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 16,
  },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 4,
  },
  bookingCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginBottom: 12,
  },
  bookingTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dinnerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.foreground,
    flex: 1,
  },
  statusBadge: {
    backgroundColor: Colors.successLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.success,
  },
  bookingMeta: {
    fontSize: 12,
    color: Colors.muted,
    marginTop: 4,
  },
  seatsCount: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.foreground,
    marginTop: 6,
  },
  noteText: {
    fontSize: 12,
    color: Colors.muted,
    fontStyle: 'italic',
    marginTop: 4,
  },
  cancelButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cancelButtonText: {
    fontSize: 12,
    color: Colors.destructive,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: Colors.muted,
  },
  exploreLink: {
    fontSize: 14,
    color: Colors.primary,
    fontWeight: '700',
    marginTop: 8,
  },
  hostedSection: {
    marginTop: 24,
  },
  hostedSectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.foreground,
    marginBottom: 12,
  },
});