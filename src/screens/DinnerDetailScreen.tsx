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
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  Linking,
  Modal,
  useWindowDimensions,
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
import { Colors } from '../constants/theme';
import { HostProfileScreen } from './src/screens/HostProfileScreen';

// Summary of a host's ratings across all of their dinners
type HostRatingSummary = {
  overallAvg: string;
  reviewCount: number;
  pastDinnerCount: number;
};

export function DinnerDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { dinnerId } = route.params;
  const { user, displayName } = useAuth();
  const { width } = useWindowDimensions();

  // Matches the breakpoints used across ExploreScreen and HostDinnerScreen
  const isTablet = width >= 680;
  const isWide = width >= 960;

  // Dinner & loading state
  const [dinner, setDinner] = useState<Dinner | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Host track-record summary shown inside "Meet Your Host"
  const [hostSummary, setHostSummary] = useState<HostRatingSummary | null>(null);

  // Full-screen photo viewer modal state
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Booking & payment state
  const [seats, setSeats] = useState(1);
  const [bookingNote, setBookingNote] = useState('');
  const [bookingInProgress, setBookingInProgress] = useState(false);
  const [bookingFeedback, setBookingFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Messaging state
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Loads the host's past dinner count and average rating across all of their dinners
  const fetchHostSummary = useCallback(async (hostId: string) => {
    try {
      const { data: hostDinners, error: dinnerErr } = await supabase
        .from('dinners')
        .select('id, starts_at')
        .eq('host_id', hostId);

      if (dinnerErr || !hostDinners) return;

      const now = Date.now();
      const pastDinnerCount = hostDinners.filter((d) => {
        const ms = new Date(d.starts_at).getTime();
        return !Number.isNaN(ms) && ms < now;
      }).length;

      const dinnerIds = hostDinners.map((d) => d.id);
      if (dinnerIds.length === 0) {
        setHostSummary({ overallAvg: 'NEW', reviewCount: 0, pastDinnerCount: 0 });
        return;
      }

      const { data: ratingRows, error: ratingErr } = await supabase
        .from('dinner_ratings')
        .select('score, taste_score, atmosphere_score, hospitality_score')
        .in('dinner_id', dinnerIds);

      if (ratingErr || !ratingRows || ratingRows.length === 0) {
        setHostSummary({ overallAvg: 'NEW', reviewCount: 0, pastDinnerCount });
        return;
      }

      const sum = ratingRows.reduce((acc, r) => {
        const hasThree =
          r.taste_score !== null &&
          r.atmosphere_score !== null &&
          r.hospitality_score !== null;
        const rowVal = hasThree
          ? ((r.taste_score ?? 0) +
              (r.atmosphere_score ?? 0) +
              (r.hospitality_score ?? 0)) /
            3
          : r.score;
        return acc + rowVal;
      }, 0);

      setHostSummary({
        overallAvg: (sum / ratingRows.length).toFixed(1),
        reviewCount: ratingRows.length,
        pastDinnerCount,
      });
    } catch {
      // Fail quietly so the dinner page still renders even if ratings aren't set up yet
    }
  }, []);

  // Fetch the dinner record from Supabase and clamp the default seat count
  const fetchDetails = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await getDinner(dinnerId);
      setDinner(data);
      if (data) {
        const remaining = seatsLeft(data);
        setSeats((current) => {
          if (remaining <= 0) return 1;
          return Math.min(Math.max(1, current), remaining);
        });
        if (data.host_id) {
          fetchHostSummary(data.host_id);
        }
      }
    } catch (e: any) {
      setLoadError(e.message || 'Could not load this dinner.');
    } finally {
      setLoading(false);
    }
  }, [dinnerId, fetchHostSummary]);

  // Fetch the message thread for this dinner (only when signed in)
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

  // Check if the user just returned from Stripe Checkout on Web (?payment=success|cancelled)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment');

    if (paymentStatus === 'success') {
      setBookingFeedback({
        type: 'success',
        text: 'Payment received! Your seat(s) are confirmed.',
      });
    } else if (paymentStatus === 'cancelled') {
      setBookingFeedback({
        type: 'error',
        text: 'Payment was cancelled. No charge was made and no seats were held.',
      });
    }
  }, []);

  useEffect(() => {
    fetchDetails();
    fetchMessages();
  }, [fetchDetails, fetchMessages]);

  // Navigate to the Bookings tab inside main-tabs safely across platforms
  const goToBookings = () => {
    navigation.navigate('main-tabs', { screen: 'bookings' });
  };

  // Opens the dedicated HostProfileScreen with this host's bio, past dinners & ratings
  const goToHostProfile = () => {
    if (!dinner) return;
    navigation.navigate('host-profile', {
      hostId: dinner.host_id,
      hostName: dinner.host_name,
    });
  };

  // Starts a Stripe Checkout session via a Supabase Edge Function.
  // Only dinner_id, seats, and note are sent so the server calculates the real price.
  const handleBooking = async () => {
    setBookingFeedback(null);

    if (!user) {
      navigation.navigate('auth');
      return;
    }

    if (!dinner) return;
    const remaining = seatsLeft(dinner);
    if (remaining <= 0) {
      setBookingFeedback({ type: 'error', text: 'Sorry, this table is now full.' });
      return;
    }

    setBookingInProgress(true);
    try {
      const returnBase =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : 'wefeast://booking';

      const { data, error } = await supabase.functions.invoke(
        'create-checkout-session',
        {
          body: {
            dinner_id: dinnerId,
            seats,
            note: bookingNote.trim() || null,
            guest_name: displayName ?? 'Guest',
            success_url: `${returnBase}?payment=success`,
            cancel_url: `${returnBase}?payment=cancelled`,
          },
        }
      );

      if (error) throw error;
      if (!data?.url) {
        throw new Error('Checkout link was not returned by the server.');
      }

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.href = data.url;
      } else {
        await Linking.openURL(data.url);
      }
    } catch (err: any) {
      setBookingFeedback({
        type: 'error',
        text:
          err.message ||
          'Could not start payment. Make sure the create-checkout-session function is deployed.',
      });
    } finally {
      setBookingInProgress(false);
    }
  };

  // Send a message to the host (or reply as host)
  const handleSendMessage = async () => {
    if (!user || !chatDraft.trim()) return;
    setChatError(null);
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
      setChatError(err.message || 'Could not send message.');
    } finally {
      setSendingMessage(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading table details…</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Error or not-found state (avoids an infinite spinner)
  if (loadError || !dinner) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.notFoundWrapper}>
          <View style={styles.notFoundCard}>
            <Text style={styles.eyebrow}>NOT FOUND</Text>
            <Text style={styles.notFoundTitle}>
              {loadError || 'We couldn’t find that table.'}
            </Text>
            <Pressable
              style={styles.backButton}
              onPress={() => navigation.navigate('main-tabs', { screen: 'explore' })}
            >
              <Text style={styles.backButtonText}>Back to Find a Table</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const left = seatsLeft(dinner);
  const maxSeatsAllowed = Math.max(1, left);
  const photos = (dinner.images ?? []).filter(Boolean);
  const mainPhoto = photos[0] ?? null;
  const sidePhotos = photos.slice(1, 4); // Up to 3 stacked on the right column
  const extraPhotoCount = Math.max(0, photos.length - 4);
  const isHost = user?.id && dinner.host_id === user.id;
  const totalAmountLabel = formatPrice(dinner.price_cents * seats);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flexOne}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* 1. Bento Photo Gallery (1 large left + stacked column right on tablet/web) */}
          {photos.length === 0 ? (
            <View style={[styles.heroPlaceholderFrame, isWide && styles.bentoWide]}>
              <Text style={styles.heroPlaceholderText}>WEFEAST!</Text>
            </View>
          ) : photos.length === 1 ? (
            <Pressable
              style={[styles.heroSingleFrame, isWide && styles.bentoWide]}
              onPress={() => setLightboxIndex(0)}
            >
              <Image
                source={{ uri: mainPhoto! }}
                style={styles.fullImage}
                resizeMode="cover"
              />
            </Pressable>
          ) : isTablet ? (
            <View style={[styles.bentoRow, isWide && styles.bentoWide]}>
              {/* Large Primary Photo (Left) */}
              <Pressable
                style={styles.bentoMain}
                onPress={() => setLightboxIndex(0)}
              >
                <Image
                  source={{ uri: mainPhoto! }}
                  style={styles.fullImage}
                  resizeMode="cover"
                />
                <View style={styles.photoCountBadge}>
                  <Text style={styles.photoCountBadgeText}>
                    {photos.length} PHOTOS
                  </Text>
                </View>
              </Pressable>

              {/* Stacked Secondary Photos (Right Column) */}
              <View style={styles.bentoSideColumn}>
                {sidePhotos.map((uri, idx) => {
                  const photoIndex = idx + 1;
                  const isLastVisible = idx === sidePhotos.length - 1;
                  const showMoreOverlay = isLastVisible && extraPhotoCount > 0;

                  return (
                    <Pressable
                      key={uri + idx}
                      style={styles.bentoSideTile}
                      onPress={() => setLightboxIndex(photoIndex)}
                    >
                      <Image
                        source={{ uri }}
                        style={styles.fullImage}
                        resizeMode="cover"
                      />
                      {showMoreOverlay && (
                        <View style={styles.moreOverlay}>
                          <Text style={styles.moreOverlayText}>
                            +{extraPhotoCount} more
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            /* Mobile compact stack: large photo + horizontal thumbnail row */
            <View style={styles.mobileGallery}>
              <Pressable
                style={styles.mobileHeroFrame}
                onPress={() => setLightboxIndex(0)}
              >
                <Image
                  source={{ uri: mainPhoto! }}
                  style={styles.fullImage}
                  resizeMode="cover"
                />
                <View style={styles.photoCountBadge}>
                  <Text style={styles.photoCountBadgeText}>
                    1 / {photos.length}
                  </Text>
                </View>
              </Pressable>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.mobileThumbRow}
              >
                {photos.slice(1).map((uri, idx) => (
                  <Pressable
                    key={uri + idx}
                    style={styles.mobileThumbTile}
                    onPress={() => setLightboxIndex(idx + 1)}
                  >
                    <Image
                      source={{ uri }}
                      style={styles.fullImage}
                      resizeMode="cover"
                    />
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 2. Title & Metadata Header */}
          <View style={styles.headerBlock}>
            <View style={styles.metaTopRow}>
              <Text style={styles.eyebrow}>{dinner.cuisine.toUpperCase()}</Text>
              <View
                style={[
                  styles.availabilityPill,
                  left === 0 && styles.availabilityPillFull,
                ]}
              >
                <Text
                  style={[
                    styles.availabilityPillText,
                    left === 0 && styles.availabilityPillTextFull,
                  ]}
                >
                  {left === 0
                    ? 'TABLE FULL'
                    : `${left} OF ${dinner.seats_total} SEATS LEFT`}
                </Text>
              </View>
            </View>

            <Text style={[styles.title, isTablet && styles.titleWide]}>
              {dinner.title}
            </Text>

            <Text style={styles.location}>
              {dinner.neighborhood}, {dinner.city} • {formatDate(dinner.starts_at)} •{' '}
              {formatTime(dinner.starts_at)}
            </Text>
          </View>

          {/* 3. Main Responsive Grid: Details (left) + Booking Sidebar (right) */}
          <View style={[styles.layoutGrid, isWide && styles.layoutGridWide]}>
            {/* Left Column */}
            <View style={styles.mainColumn}>
              {/* About the Evening */}
              {dinner.description ? (
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardStep}>01</Text>
                    <Text style={styles.cardTitle}>ABOUT THE EVENING</Text>
                  </View>
                  <View style={styles.cardBody}>
                    <Text style={styles.description}>{dinner.description}</Text>
                  </View>
                </View>
              ) : null}

              {/* Set Menu Courses */}
              <View style={styles.card}>
                <View style={[styles.cardHeader, styles.cardHeaderBetween]}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.cardStep}>02</Text>
                    <Text style={styles.cardTitle}>THE EVENING, COURSE BY COURSE</Text>
                  </View>
                  <Text style={styles.cardSubLabel}>PRIX-FIXE</Text>
                </View>

                <View style={styles.cardBody}>
                  {dinner.courses.length === 0 ? (
                    <Text style={styles.mutedText}>
                      Menu courses will be shared by the host soon.
                    </Text>
                  ) : (
                    dinner.courses.map((course, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.courseRow,
                          idx === dinner.courses.length - 1 && styles.courseRowLast,
                        ]}
                      >
                        <Text style={styles.courseIndex}>
                          {String(idx + 1).padStart(2, '0')}
                        </Text>
                        <View style={styles.flexOne}>
                          <Text style={styles.courseName}>{course.name}</Text>
                          {course.detail ? (
                            <Text style={styles.courseDetail}>{course.detail}</Text>
                          ) : null}
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </View>

              {/* Drink Policy & Inclusions */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardStep}>03</Text>
                  <Text style={styles.cardTitle}>DRINKS & WHAT’S INCLUDED</Text>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.tagsContainer}>
                    <View style={[styles.tagBadge, styles.tagBadgeHighlight]}>
                      <Text style={[styles.tagBadgeText, styles.tagBadgeTextHighlight]}>
                        {DRINK_LABELS[dinner.drinks] ?? dinner.drinks}
                      </Text>
                    </View>
                    {dinner.includes.map((inc, i) => (
                      <View key={i} style={styles.tagBadge}>
                        <Text style={styles.tagBadgeText}>{inc}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              {/* Host Profile Card — links directly to HostProfileScreen */}
              <Pressable style={styles.card} onPress={goToHostProfile}>
                <View style={[styles.cardHeader, styles.cardHeaderBetween]}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.cardStep}>04</Text>
                    <Text style={styles.cardTitle}>MEET YOUR HOST</Text>
                  </View>
                  <Text style={styles.cardSubLink}>VIEW PROFILE →</Text>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.hostRow}>
                    {dinner.host_avatar_url ? (
                      <Image
                        source={{ uri: dinner.host_avatar_url }}
                        style={styles.hostAvatar}
                      />
                    ) : (
                      <View style={[styles.hostAvatar, styles.hostAvatarPlaceholder]}>
                        <Text style={styles.hostAvatarInitial}>
                          {dinner.host_name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={styles.flexOne}>
                      <Text style={styles.hostName}>Hosted by {dinner.host_name}</Text>

                      {/* Live rating & past dinners summary */}
                      {hostSummary ? (
                        <Text style={styles.hostStatsText}>
                          {hostSummary.reviewCount > 0
                            ? `★ ${hostSummary.overallAvg}/10 (${hostSummary.reviewCount} ${
                                hostSummary.reviewCount === 1 ? 'review' : 'reviews'
                              })`
                            : 'New host'}
                          {hostSummary.pastDinnerCount > 0
                            ? ` • ${hostSummary.pastDinnerCount} past ${
                                hostSummary.pastDinnerCount === 1 ? 'dinner' : 'dinners'
                              }`
                            : ''}
                        </Text>
                      ) : null}

                      {dinner.host_bio ? (
                        <Text style={styles.hostBio}>{dinner.host_bio}</Text>
                      ) : (
                        <Text style={styles.hostBio}>
                          WeFeast! table host in {dinner.neighborhood}.
                        </Text>
                      )}
                    </View>
                  </View>

                 <Pressable
                    style={({ pressed }) => [
                      styles.viewHostButton,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={goToHostProfile}
                    accessibilityRole="link"
                    accessibilityLabel={`View ${dinner.host_name}'s host profile, past dinners, and ratings`}
                  >
                    <Text style={styles.viewHostButtonText}>
                      See past dinners, bio & Taste / Atmosphere / Hospitality scores →
                    </Text>
                  </Pressable>
                </View>
              </Pressable>

              {/* Host Messaging Thread */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardStep}>05</Text>
                  <Text style={styles.cardTitle}>MESSAGE THE HOST</Text>
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.chatSubtitle}>
                    Ask about food allergies, stairs, pets, or arrival instructions.
                  </Text>

                  {user ? (
                    <>
                      <View style={styles.chatHistory}>
                        {messages.length === 0 ? (
                          <Text style={styles.noMessagesText}>
                            No messages yet. Send a quick note to the host.
                          </Text>
                        ) : (
                          messages.map((m) => {
                            const isMine = m.sender_id === user.id;
                            return (
                              <View
                                key={m.id}
                                style={[
                                  styles.messageBubble,
                                  isMine
                                    ? styles.myMessageBubble
                                    : styles.hostMessageBubble,
                                ]}
                              >
                                <Text style={styles.messageSender}>
                                  {isMine ? 'You' : m.sender_name ?? dinner.host_name}
                                </Text>
                                <Text style={styles.messageBody}>{m.body}</Text>
                              </View>
                            );
                          })
                        )}
                      </View>

                      {chatError && (
                        <View style={styles.inlineError}>
                          <Text style={styles.inlineErrorText}>{chatError}</Text>
                        </View>
                      )}

                      <View style={styles.chatInputRow}>
                        <TextInput
                          style={styles.chatTextInput}
                          placeholder="Type a message..."
                          placeholderTextColor={Colors.muted}
                          value={chatDraft}
                          onChangeText={setChatDraft}
                        />
                        <Pressable
                          style={[
                            styles.sendButton,
                            (sendingMessage || !chatDraft.trim()) && styles.disabled,
                          ]}
                          onPress={handleSendMessage}
                          disabled={sendingMessage || !chatDraft.trim()}
                        >
                          <Text style={styles.sendButtonText}>
                            {sendingMessage ? '…' : 'Send'}
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <Pressable
                      style={styles.authPromptButton}
                      onPress={() => navigation.navigate('auth')}
                    >
                      <Text style={styles.authPromptText}>
                        Sign in to message {dinner.host_name} →
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>

            {/* Right Column: Reservation & Checkout Widget */}
            <View style={[styles.sidebarColumn, isWide && styles.sidebarColumnWide]}>
              <View style={styles.reservationCard}>
                <Text style={styles.eyebrow}>RESERVE A SEAT</Text>

                <View style={styles.priceRow}>
                  <Text style={styles.priceAmount}>
                    {formatPrice(dinner.price_cents)}
                  </Text>
                  <Text style={styles.priceUnit}> / seat</Text>
                </View>

                <Text style={styles.seatsLeftNote}>
                  {left === 0
                    ? 'Sold out'
                    : `${left} of ${dinner.seats_total} seats remaining`}
                </Text>

                {isHost && (
                  <View style={styles.hostNotice}>
                    <Text style={styles.hostNoticeText}>
                      You’re hosting this table. Guest bookings appear in My Seats.
                    </Text>
                  </View>
                )}

                {/* Guest Counter Stepper */}
                <View style={styles.stepperContainer}>
                  <Pressable
                    style={[styles.stepperButton, seats <= 1 && styles.disabled]}
                    onPress={() => setSeats((s) => Math.max(1, s - 1))}
                    disabled={seats <= 1 || left === 0}
                  >
                    <Text style={styles.stepperButtonText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepperLabel}>
                    {seats} {seats === 1 ? 'Guest' : 'Guests'}
                  </Text>
                  <Pressable
                    style={[
                      styles.stepperButton,
                      seats >= maxSeatsAllowed && styles.disabled,
                    ]}
                    onPress={() => setSeats((s) => Math.min(maxSeatsAllowed, s + 1))}
                    disabled={seats >= maxSeatsAllowed || left === 0}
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

                <View style={styles.summaryDivider} />

                <View style={styles.summaryTotalRow}>
                  <Text style={styles.summaryLabel}>Total due</Text>
                  <Text style={styles.summaryTotalAmount}>{totalAmountLabel}</Text>
                </View>

                {/* Inline booking status feedback */}
                {bookingFeedback && (
                  <View
                    style={[
                      styles.feedbackBanner,
                      bookingFeedback.type === 'success'
                        ? styles.feedbackSuccess
                        : styles.feedbackError,
                    ]}
                  >
                    <Text
                      style={
                        bookingFeedback.type === 'success'
                          ? styles.feedbackSuccessText
                          : styles.feedbackErrorText
                      }
                    >
                      {bookingFeedback.text}
                    </Text>
                    {bookingFeedback.type === 'success' && (
                      <Pressable onPress={goToBookings} style={styles.viewBookingsLink}>
                        <Text style={styles.viewBookingsLinkText}>View My Seats →</Text>
                      </Pressable>
                    )}
                  </View>
                )}

                <Pressable
                  onPress={handleBooking}
                  disabled={left === 0 || bookingInProgress}
                  style={[
                    styles.reserveButton,
                    (left === 0 || bookingInProgress) && styles.disabled,
                  ]}
                >
                  {bookingInProgress ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.reserveButtonText}>
                      {left === 0
                        ? 'Table is Full'
                        : !user
                        ? 'Sign In to Reserve'
                        : `Reserve & Pay ${totalAmountLabel}`}
                    </Text>
                  )}
                </Pressable>

                <Text style={styles.secureNote}>
                  Secure checkout powered by Stripe. You won’t be charged until you complete payment.
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Full-Screen Photo Lightbox Modal */}
      <Modal
        visible={lightboxIndex !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxIndex(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <View style={styles.lightboxHeader}>
            <Text style={styles.lightboxCounter}>
              {lightboxIndex !== null ? `${lightboxIndex + 1} / ${photos.length}` : ''}
            </Text>
            <Pressable
              style={styles.lightboxCloseBtn}
              onPress={() => setLightboxIndex(null)}
            >
              <Text style={styles.lightboxCloseText}>Close ×</Text>
            </Pressable>
          </View>

          {lightboxIndex !== null && photos[lightboxIndex] ? (
            <Image
              source={{ uri: photos[lightboxIndex] }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}

          {photos.length > 1 && lightboxIndex !== null && (
            <View style={styles.lightboxControls}>
              <Pressable
                style={styles.lightboxNavBtn}
                onPress={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev - 1 + photos.length) % photos.length
                  )
                }
              >
                <Text style={styles.lightboxNavText}>← Prev</Text>
              </Pressable>
              <Pressable
                style={styles.lightboxNavBtn}
                onPress={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % photos.length
                  )
                }
              >
                <Text style={styles.lightboxNavText}>Next →</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flexOne: {
    flex: 1,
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
  scrollContent: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'web' ? 20 : 12,
    paddingBottom: 60,
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },

  // Not found state
  notFoundWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  notFoundCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
  },
  notFoundTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 8,
    textAlign: 'center',
  },
  backButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 6,
    marginTop: 18,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // 1. Bento Photo Gallery
  heroPlaceholderFrame: {
    width: '100%',
    height: 260,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlaceholderText: {
    letterSpacing: 3,
    fontWeight: '800',
    fontSize: 16,
    color: Colors.muted,
  },
  heroSingleFrame: {
    width: '100%',
    height: 280,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
  },
  bentoRow: {
    flexDirection: 'row',
    height: 300,
    gap: 8,
  },
  bentoWide: {
    height: 400,
  },
  bentoMain: {
    flex: 2,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
    position: 'relative',
  },
  bentoSideColumn: {
    flex: 1,
    gap: 8,
  },
  bentoSideTile: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
    position: 'relative',
  },
  photoCountBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    backgroundColor: 'rgba(28, 25, 23, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  photoCountBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
 moreOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(28, 25, 23, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreOverlayText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },

  // Mobile gallery strip
  mobileGallery: {
    gap: 8,
  },
  mobileHeroFrame: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
    position: 'relative',
  },
  mobileThumbRow: {
    gap: 8,
  },
  mobileThumbTile: {
    width: 108,
    height: 76,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.raise,
  },

  // Lightbox Modal
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 13, 12, 0.94)',
    paddingHorizontal: 16,
    paddingVertical: 24,
    justifyContent: 'space-between',
  },
  lightboxHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lightboxCounter: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
  },
  lightboxCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  lightboxCloseText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  lightboxImage: {
    flex: 1,
    width: '100%',
    marginVertical: 16,
  },
  lightboxControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  lightboxNavBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  lightboxNavText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // 2. Title & Meta
  headerBlock: {
    paddingTop: 20,
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    marginBottom: 20,
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  availabilityPill: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  availabilityPillFull: {
    backgroundColor: Colors.raise,
  },
  availabilityPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.primary,
  },
  availabilityPillTextFull: {
    color: Colors.muted,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 8,
    lineHeight: 32,
    letterSpacing: -0.4,
  },
  titleWide: {
    fontSize: 34,
    lineHeight: 40,
  },
  location: {
    fontSize: 14,
    color: Colors.muted,
    marginTop: 6,
  },

  // 3. Layout Grid
  layoutGrid: {
    flexDirection: 'column',
    gap: 16,
  },
  layoutGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
  },
  mainColumn: {
    flex: 1,
    gap: 16,
  },
  sidebarColumn: {
    width: '100%',
  },
  sidebarColumnWide: {
    width: 340,
  },

  // Editorial Cards
  card: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    shadowColor: Colors.foreground,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.raise,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cardHeaderBetween: {
    justifyContent: 'space-between',
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  cardStep: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
    letterSpacing: 1,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.foreground,
    letterSpacing: 1.2,
  },
  cardSubLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
  cardSubLink: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.primary,
  },
  cardBody: {
    padding: 16,
  },
  description: {
    fontSize: 15,
    color: Colors.foreground,
    lineHeight: 24,
  },
  mutedText: {
    fontSize: 13,
    color: Colors.muted,
  },

  // Courses
  courseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  courseRowLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  courseIndex: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 2,
    width: 22,
  },
  courseName: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.foreground,
  },
  courseDetail: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 3,
    lineHeight: 19,
  },

  // Tags
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagBadge: {
    backgroundColor: Colors.background,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tagBadgeHighlight: {
    backgroundColor: Colors.primaryLight,
    borderColor: Colors.border,
  },
  tagBadgeText: {
    fontSize: 12,
    color: Colors.foreground,
    fontWeight: '500',
  },
  tagBadgeTextHighlight: {
    color: Colors.primary,
    fontWeight: '700',
  },

  // Host Profile Card
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  hostAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  hostAvatarPlaceholder: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostAvatarInitial: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.primary,
  },
  hostName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.foreground,
  },
  hostStatsText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 3,
  },
  hostBio: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
    lineHeight: 19,
  },
  viewHostButton: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.raise,
  },
  viewHostButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },

  // Reservation Card
  reservationCard: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    shadowColor: Colors.foreground,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 6,
  },
  priceAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.foreground,
  },
  priceUnit: {
    fontSize: 14,
    color: Colors.muted,
  },
  seatsLeftNote: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
    marginTop: 4,
  },
  hostNotice: {
    backgroundColor: Colors.raise,
    borderRadius: 6,
    padding: 10,
    marginTop: 12,
  },
  hostNoticeText: {
    fontSize: 12,
    color: Colors.muted,
    lineHeight: 17,
  },
  stepperContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    marginTop: 16,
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
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    padding: 10,
    fontSize: 14,
    color: Colors.foreground,
    marginTop: 12,
    minHeight: 62,
    textAlignVertical: 'top',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 14,
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.muted,
  },
  summaryTotalAmount: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.foreground,
  },
  feedbackBanner: {
    marginTop: 12,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: Colors.successLight,
    borderColor: '#BBF7D0',
  },
  feedbackError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  feedbackSuccessText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.success,
  },
  feedbackErrorText: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.destructive,
  },
  viewBookingsLink: {
    marginTop: 6,
  },
  viewBookingsLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  reserveButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 14,
  },
  reserveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secureNote: {
    fontSize: 11,
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 16,
  },

  // Messaging
  chatSubtitle: {
    fontSize: 13,
    color: Colors.muted,
    marginBottom: 12,
  },
  chatHistory: {
    gap: 8,
    marginBottom: 12,
  },
  noMessagesText: {
    fontSize: 13,
    fontStyle: 'italic',
    color: Colors.muted,
  },
  messageBubble: {
    padding: 10,
    borderRadius: 8,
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
    lineHeight: 19,
  },
  inlineError: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    marginBottom: 8,
  },
  inlineErrorText: {
    fontSize: 12,
    color: Colors.destructive,
  },
  chatInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13,
    color: Colors.foreground,
  },
  sendButton: {
    backgroundColor: Colors.foreground,
    paddingHorizontal: 18,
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
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  authPromptText: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.5,
  },
});