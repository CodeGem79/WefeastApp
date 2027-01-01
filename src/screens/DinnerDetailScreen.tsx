import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import {
  getDinner,
  formatPrice,
  formatDate,
  formatTime,
  seatsLeft,
  DRINK_LABELS,
  type Dinner,
  type Message,
} from '../lib/dinners';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { Colors } from '../constants/themes';

export function DinnerDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { dinnerId } = route.params;
  const { user, displayName } = useAuth();

  const [dinner, setDinner] = useState<Dinner | null>(null);
  const [loading, setLoading] = useState(true);
  const [seats, setSeats] = useState(2);
  const [bookingNote, setBookingNote] = useState('');
  const [bookingInProgress, setBookingInProgress] = useState(false);

  // Messaging state
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  const fetchDetails = useCallback(async () => {
    try {
      const data = await getDinner(dinnerId);
      setDinner(data);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [dinnerId]);

  const fetchMessages = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('messages')
      .select('id, dinner_id, guest_id, sender_id, sender_name, body, created_at')
      .eq('dinner_id', dinnerId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setMessages(data as Message[]);
    }
  }, [dinnerId, user]);

  useEffect(() => {
    fetchDetails();
    fetchMessages();
  }, [fetchDetails, fetchMessages]);

  const handleBooking = async () => {
    if (!user) {
      Alert.alert('Sign In Required', 'Please sign in or join to reserve a seat at the table.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => navigation.navigate('auth') },
      ]);
      return;
    }

    setBookingInProgress(true);
    try {
      const { error } = await supabase.from('bookings').insert({
        dinner_id: dinnerId,
        guest_id: user.id,
        guest_name: displayName,
        seats,
        note: bookingNote.trim() || null,
      });

      if (error) throw error;

      Alert.alert('Reserved!', `Your ${seats} seat(s) have been booked.`, [
        { text: 'OK', onPress: () => navigation.navigate('bookings') },
      ]);
      fetchDetails();
    } catch (err: any) {
      Alert.alert('Booking Error', err.message);
    } finally {
      setBookingInProgress(false);
    }
  };

  const handleSendMessage = async () => {
    if (!user || !chatDraft.trim()) return;
    setSendingMessage(true);
    try {
      const isHost = dinner?.host_id === user.id;
      const guestId = isHost ? messages[0]?.guest_id ?? user.id : user.id;

      const { error } = await supabase.from('messages').insert({
        dinner_id: dinnerId,
        guest_id: guestId,
        sender_id: user.id,
        sender_name: displayName,
        body: chatDraft.trim(),
      });

      if (error) throw error;
      setChatDraft('');
      fetchMessages();
    } catch (err: any) {
      Alert.alert('Message Error', err.message);
    } finally {
      setSendingMessage(false);
    }
  };

  if (loading || !dinner) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const left = seatsLeft(dinner);
  const maxSeatsAllowed = Math.max(1, left);
  const heroImage = dinner.images && dinner.images[0] ? dinner.images[0] : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Hero Image */}
          {heroImage ? (
            <Image source={{ uri: heroImage }} style={styles.heroImage} resizeMode="cover" />
          ) : (
            <View style={styles.heroPlaceholder}>
              <Text style={styles.heroPlaceholderText}>WEFEAST!</Text>
            </View>
          )}

          <View style={styles.innerContent}>
            {/* Title & Metadata */}
            <Text style={styles.cuisine}>{dinner.cuisine.toUpperCase()}</Text>
            <Text style={styles.title}>{dinner.title}</Text>
            <Text style={styles.location}>
              {dinner.neighborhood}, {dinner.city} • {formatDate(dinner.starts_at)} • {formatTime(dinner.starts_at)}
            </Text>

            {dinner.description && <Text style={styles.description}>{dinner.description}</Text>}

            {/* Set Menu Courses */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeaderLabel}>THE EVENING, COURSE BY COURSE</Text>
                <Text style={styles.sectionSubLabel}>PRIX-FIXE</Text>
              </View>

              {dinner.courses.map((course, idx) => (
                <View key={idx} style={styles.courseRow}>
                  <Text style={styles.courseIndex}>{String(idx + 1).padStart(2, '0')}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.courseName}>{course.name}</Text>
                    {course.detail ? <Text style={styles.courseDetail}>{course.detail}</Text> : null}
                  </View>
                </View>
              ))}
            </View>

            {/* Inclusions & Drink Policy */}
            <View style={styles.tagsContainer}>
              <View style={styles.tagBadge}>
                <Text style={styles.tagBadgeText}>{DRINK_LABELS[dinner.drinks] ?? dinner.drinks}</Text>
              </View>
              {dinner.includes.map((inc, i) => (
                <View key={i} style={styles.tagBadge}>
                  <Text style={styles.tagBadgeText}>{inc}</Text>
                </View>
              ))}
            </View>

            {/* Host Profile */}
            <View style={styles.hostCard}>
              {dinner.host_avatar_url ? (
                <Image source={{ uri: dinner.host_avatar_url }} style={styles.hostAvatar} />
              ) : (
                <View style={[styles.hostAvatar, styles.hostAvatarPlaceholder]}>
                  <Text style={styles.hostAvatarInitial}>{dinner.host_name.charAt(0)}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.hostName}>Hosted by {dinner.host_name}</Text>
                {dinner.host_bio && <Text style={styles.hostBio}>{dinner.host_bio}</Text>}
              </View>
            </View>

            {/* Reservation Widget */}
            <View style={styles.reservationBox}>
              <View style={styles.reservationPriceRow}>
                <Text style={styles.reservationPrice}>{formatPrice(dinner.price_cents)}</Text>
                <Text style={styles.reservationPriceUnit}> / seat</Text>
              </View>
              <Text style={styles.reservationSeatsLeft}>{left} of {dinner.seats_total} seats remaining</Text>

              {/* Guest Stepper */}
              <View style={styles.stepperContainer}>
                <Pressable
                  style={styles.stepperButton}
                  onPress={() => setSeats((s) => Math.max(1, s - 1))}
                >
                  <Text style={styles.stepperButtonText}>-</Text>
                </Pressable>
                <Text style={styles.stepperLabel}>
                  {seats} {seats === 1 ? 'Guest' : 'Guests'}
                </Text>
                <Pressable
                  style={styles.stepperButton}
                  onPress={() => setSeats((s) => Math.min(maxSeatsAllowed, s + 1))}
                >
                  <Text style={styles.stepperButtonText}>+</Text>
                </Pressable>
              </View>

              {user && (
                <TextInput
                  placeholder="Dietary requirements or notes for the host"
                  placeholderTextColor={Colors.muted}
                  value={bookingNote}
                  onChangeText={setBookingNote}
                  style={styles.noteInput}
                  multiline
                />
              )}

              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryLabel}>Total Due</Text>
                <Text style={styles.summaryTotalAmount}>{formatPrice(dinner.price_cents * seats)}</Text>
              </View>

              <Pressable
                onPress={handleBooking}
                disabled={left === 0 || bookingInProgress}
                style={[
                  styles.reserveButton,
                  (left === 0 || bookingInProgress) && styles.reserveButtonDisabled,
                ]}
              >
                {bookingInProgress ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.reserveButtonText}>
                    {left === 0 ? 'Table is Full' : `Reserve ${seats} Seat(s)`}
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Host Messaging Thread */}
            <View style={styles.chatSection}>
              <Text style={styles.sectionHeaderLabel}>MESSAGE THE HOST</Text>
              <Text style={styles.chatSubtitle}>Ask about food allergies, stairs, pets, or arrival instructions.</Text>

              {user ? (
                <>
                  <View style={styles.chatHistory}>
                    {messages.length === 0 ? (
                      <Text style={styles.noMessagesText}>No messages yet. Send a note to the host.</Text>
                    ) : (
                      messages.map((m) => {
                        const isMine = m.sender_id === user.id;
                        return (
                          <View
                            key={m.id}
                            style={[
                              styles.messageBubble,
                              isMine ? styles.myMessageBubble : styles.hostMessageBubble,
                            ]}
                          >
                            <Text style={styles.messageSender}>{isMine ? 'You' : m.sender_name ?? dinner.host_name}</Text>
                            <Text style={styles.messageBody}>{m.body}</Text>
                          </View>
                        );
                      })
                    )}
                  </View>

                  <View style={styles.chatInputRow}>
                    <TextInput
                      style={styles.chatTextInput}
                      placeholder="Type a message..."
                      placeholderTextColor={Colors.muted}
                      value={chatDraft}
                      onChangeText={setChatDraft}
                    />
                    <Pressable
                      style={styles.sendButton}
                      onPress={handleSendMessage}
                      disabled={sendingMessage || !chatDraft.trim()}
                    >
                      <Text style={styles.sendButtonText}>Send</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable style={styles.authPromptButton} onPress={() => navigation.navigate('auth')}>
                  <Text style={styles.authPromptText}>Sign in to message {dinner.host_name}</Text>
                </Pressable>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  scrollContent: {
    paddingBottom: 60,
  },
  heroImage: {
    width: '100%',
    height: 250,
  },
  heroPlaceholder: {
    width: '100%',
    height: 200,
    backgroundColor: Colors.raise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlaceholderText: {
    letterSpacing: 2,
    fontWeight: '700',
    color: Colors.muted,
  },
  innerContent: {
    padding: 16,
  },
  cuisine: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.primary,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 4,
  },
  location: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 6,
  },
  description: {
    fontSize: 14,
    color: Colors.foreground,
    lineHeight: 22,
    marginTop: 14,
  },
  sectionCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.primary,
  },
  sectionSubLabel: {
    fontSize: 11,
    color: Colors.muted,
    fontWeight: '600',
  },
  courseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 6,
    gap: 12,
  },
  courseIndex: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.muted,
    marginTop: 2,
  },
  courseName: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.foreground,
  },
  courseDetail: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 2,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  tagBadge: {
    backgroundColor: Colors.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tagBadgeText: {
    fontSize: 12,
    color: Colors.foreground,
    fontWeight: '500',
  },
  hostCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  hostAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  hostAvatarPlaceholder: {
    backgroundColor: Colors.raise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostAvatarInitial: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.foreground,
  },
  hostName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.foreground,
  },
  hostBio: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
  },
  reservationBox: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginTop: 20,
  },
  reservationPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  reservationPrice: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.foreground,
  },
  reservationPriceUnit: {
    fontSize: 14,
    color: Colors.muted,
  },
  reservationSeatsLeft: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
    marginTop: 4,
  },
  stepperContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    marginTop: 14,
    overflow: 'hidden',
  },
  stepperButton: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: Colors.raise,
  },
  stepperButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.foreground,
  },
  stepperLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.foreground,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    padding: 10,
    fontSize: 14,
    color: Colors.foreground,
    marginTop: 12,
    minHeight: 50,
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  summaryLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.foreground,
  },
  summaryTotalAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.foreground,
  },
  reserveButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 14,
  },
  reserveButtonDisabled: {
    opacity: 0.5,
  },
  reserveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  chatSection: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginTop: 20,
  },
  chatSubtitle: {
    fontSize: 12,
    color: Colors.muted,
    marginVertical: 4,
  },
  chatHistory: {
    marginVertical: 12,
    gap: 8,
  },
  noMessagesText: {
    fontSize: 12,
    fontStyle: 'italic',
    color: Colors.muted,
  },
  messageBubble: {
    padding: 10,
    borderRadius: 6,
    maxWidth: '85%',
  },
  myMessageBubble: {
    backgroundColor: Colors.primaryLight,
    alignSelf: 'flex-end',
  },
  hostMessageBubble: {
    backgroundColor: Colors.raise,
    alignSelf: 'flex-start',
  },
  messageSender: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.muted,
    marginBottom: 2,
  },
  messageBody: {
    fontSize: 13,
    color: Colors.foreground,
  },
  chatInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  chatTextInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 13,
    color: Colors.foreground,
  },
  sendButton: {
    backgroundColor: Colors.foreground,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 6,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  authPromptButton: {
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 8,
  },
  authPromptText: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '600',
  },
});