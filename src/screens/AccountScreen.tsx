import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  Platform,
  Alert,
  RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import {
  formatDate,
  formatTime,
  formatPrice,
  type Booking,
  type Dinner,
} from '../lib/dinners';
import { Colors } from '../constants/theme';

// Local types for messages and ratings fetched on this screen
type InboxItem = {
  dinner_id: string;
  dinner_title: string;
  latest_sender: string;
  latest_body: string;
  latest_at: string;
  is_from_me: boolean;
};

type DinnerRating = {
  id?: string;
  dinner_id: string;
  score: number;
  taste_score: number | null;
  atmosphere_score: number | null;
  hospitality_score: number | null;
  comment: string | null;
};

const SCORE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function AccountScreen() {
  const navigation = useNavigation<any>();
  const { user, displayName, loading: authLoading } = useAuth();

  // Profile form state
  const [nameInput, setNameInput] = useState(displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Activity data state (diner + host)
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [hostedDinners, setHostedDinners] = useState<Dinner[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [ratingsByDinner, setRatingsByDinner] = useState<Record<string, DinnerRating>>({});
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingDinnerId, setTogglingDinnerId] = useState<string | null>(null);

  // Draft rating UI state (which dinner is currently being rated + 3 category scores)
  const [ratingDinnerId, setRatingDinnerId] = useState<string | null>(null);
  const [draftTaste, setDraftTaste] = useState<number>(8);
  const [draftAtmosphere, setDraftAtmosphere] = useState<number>(8);
  const [draftHospitality, setDraftHospitality] = useState<number>(8);
  const [draftComment, setDraftComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  // Live 1-decimal preview of the average while the guest taps scores
  const draftAverage = useMemo(
    () => ((draftTaste + draftAtmosphere + draftHospitality) / 3).toFixed(1),
    [draftTaste, draftAtmosphere, draftHospitality]
  );

  // Keep the display name input synced when auth state finishes loading
  useEffect(() => {
    setNameInput(displayName ?? '');
  }, [displayName]);

  // Loads bookings, hosted dinners, grouped messages, and saved ratings for this user
  const fetchAccountData = useCallback(async () => {
    if (!user) {
      setBookings([]);
      setHostedDinners([]);
      setInbox([]);
      setRatingsByDinner({});
      setLoadingActivity(false);
      setRefreshing(false);
      return;
    }

    try {
      // 1. Fetch all dinners the user has booked as a guest
      const { data: bookingRows, error: bookingErr } = await supabase
        .from('bookings')
        .select('*, dinners(*)')
        .eq('guest_id', user.id)
        .order('created_at', { ascending: false });

      if (bookingErr) throw bookingErr;
      setBookings((bookingRows ?? []) as Booking[]);

      // 2. Fetch all dinners created/hosted by this user (upcoming + past, live + hidden)
      const { data: hostRows, error: hostErr } = await supabase
        .from('dinners')
        .select('*')
        .eq('host_id', user.id)
        .order('starts_at', { ascending: false });

      if (hostErr) throw hostErr;
      setHostedDinners((hostRows ?? []) as Dinner[]);

      // 3. Fetch messages involving this user and group to the latest message per dinner
      const { data: msgRows, error: msgErr } = await supabase
        .from('messages')
        .select(
          'id, dinner_id, guest_id, sender_id, sender_name, body, created_at, dinners(title)'
        )
        .order('created_at', { ascending: false });

      if (!msgErr && msgRows) {
        const grouped = new Map<string, InboxItem>();
        for (const row of msgRows as any[]) {
          if (!grouped.has(row.dinner_id)) {
            grouped.set(row.dinner_id, {
              dinner_id: row.dinner_id,
              dinner_title: row.dinners?.title ?? 'Dinner Table',
              latest_sender:
                row.sender_id === user.id ? 'You' : row.sender_name ?? 'Host',
              latest_body: row.body,
              latest_at: row.created_at,
              is_from_me: row.sender_id === user.id,
            });
          }
        }
        setInbox(Array.from(grouped.values()));
      }

      // 4. Fetch any ratings the user has already submitted (including the 3 category scores)
      const { data: ratingRows, error: ratingErr } = await supabase
        .from('dinner_ratings')
        .select(
          'id, dinner_id, score, taste_score, atmosphere_score, hospitality_score, comment'
        )
        .eq('guest_id', user.id);

      if (!ratingErr && ratingRows) {
        const map: Record<string, DinnerRating> = {};
        for (const r of ratingRows as DinnerRating[]) {
          map[r.dinner_id] = r;
        }
        setRatingsByDinner(map);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not load your account activity.',
      });
    } finally {
      setLoadingActivity(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      fetchAccountData();
    }
  }, [authLoading, fetchAccountData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAccountData();
  }, [fetchAccountData]);

  // Split booked dinners into Upcoming vs Past based on current date/time
  const { upcomingBookings, pastBookings } = useMemo(() => {
    const now = Date.now();
    const upcoming: Booking[] = [];
    const past: Booking[] = [];

    for (const b of bookings) {
      const startsAtMs = b.dinners?.starts_at
        ? new Date(b.dinners.starts_at).getTime()
        : null;
      if (startsAtMs !== null && startsAtMs < now) {
        past.push(b);
      } else {
        upcoming.push(b);
      }
    }

    return { upcomingBookings: upcoming, pastBookings: past };
  }, [bookings]);

  // Split hosted dinners into Upcoming vs Past based on current date/time
  const { upcomingHosted, pastHosted } = useMemo(() => {
    const now = Date.now();
    const upcoming: Dinner[] = [];
    const past: Dinner[] = [];

    for (const d of hostedDinners) {
      const startsAtMs = new Date(d.starts_at).getTime();
      if (!Number.isNaN(startsAtMs) && startsAtMs < now) {
        past.push(d);
      } else {
        upcoming.push(d);
      }
    }

    return { upcomingHosted: upcoming, pastHosted: past };
  }, [hostedDinners]);

  // Saves changes to the user's display name in Supabase Auth metadata
  const handleSaveProfile = async () => {
    if (!user) return;
    setFeedback(null);

    if (!nameInput.trim()) {
      setFeedback({ type: 'error', text: 'Display name cannot be empty.' });
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { display_name: nameInput.trim() },
      });
      if (error) throw error;
      setFeedback({ type: 'success', text: 'Profile updated.' });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  // Toggles a hosted dinner between published (visible on Explore) and hidden (draft)
  const handleTogglePublished = async (dinner: Dinner) => {
    if (!user) return;
    setFeedback(null);
    setTogglingDinnerId(dinner.id);

    const nextPublished = !dinner.published;
    try {
      const { error } = await supabase
        .from('dinners')
        .update({ published: nextPublished })
        .eq('id', dinner.id)
        .eq('host_id', user.id);

      if (error) throw error;

      // Update local state immediately so the badge flips without waiting for a full reload
      setHostedDinners((prev) =>
        prev.map((item) =>
          item.id === dinner.id ? { ...item, published: nextPublished } : item
        )
      );
      setFeedback({
        type: 'success',
        text: nextPublished
          ? `"${dinner.title}" is now live on Find a Table.`
          : `"${dinner.title}" is now hidden from Find a Table.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not update dinner visibility.',
      });
    } finally {
      setTogglingDinnerId(null);
    }
  };

  // Opens the inline rating composer pre-filled with any existing 3-category rating
  const openRatingForm = (dinnerId: string) => {
    const existing = ratingsByDinner[dinnerId];
    const fallback = existing?.score ?? 8;
    setRatingDinnerId(dinnerId);
    setDraftTaste(existing?.taste_score ?? fallback);
    setDraftAtmosphere(existing?.atmosphere_score ?? fallback);
    setDraftHospitality(existing?.hospitality_score ?? fallback);
    setDraftComment(existing?.comment ?? '');
    setFeedback(null);
  };

  // Inserts or updates the user's 3-category rating and averaged overall score in Supabase
  const handleSubmitRating = async (dinnerId: string) => {
    if (!user) return;
    setSubmittingRating(true);
    setFeedback(null);

    // Overall integer score stored for backwards compatibility with the original column
    const overallScore = Math.round(
      (draftTaste + draftAtmosphere + draftHospitality) / 3
    );

    try {
      const { error } = await supabase.from('dinner_ratings').upsert(
        {
          dinner_id: dinnerId,
          guest_id: user.id,
          score: overallScore,
          taste_score: draftTaste,
          atmosphere_score: draftAtmosphere,
          hospitality_score: draftHospitality,
          comment: draftComment.trim() || null,
        },
        { onConflict: 'dinner_id,guest_id' }
      );

      if (error) throw error;

      setRatingsByDinner((prev) => ({
        ...prev,
        [dinnerId]: {
          dinner_id: dinnerId,
          score: overallScore,
          taste_score: draftTaste,
          atmosphere_score: draftAtmosphere,
          hospitality_score: draftHospitality,
          comment: draftComment.trim() || null,
        },
      }));
      setRatingDinnerId(null);
      setFeedback({
        type: 'success',
        text: 'Thanks! Your Taste, Atmosphere & Hospitality scores were saved.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text:
          err.message ||
          'Could not save rating. Check that the taste_score, atmosphere_score, and hospitality_score columns exist on dinner_ratings.',
      });
    } finally {
      setSubmittingRating(false);
    }
  };

  // Signs out of Supabase and returns to Explore
  const performSignOut = async () => {
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      navigation.navigate('explore');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Sign out failed.' });
    } finally {
      setSigningOut(false);
    }
  };

  // Cross-platform confirmation dialog (Web vs iOS/Android)
  const handleSignOut = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Sign out of WeFeast!?')) {
        performSignOut();
      }
      return;
    }

    Alert.alert('Sign Out', 'Are you sure you want to sign out of WeFeast!?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: performSignOut },
    ]);
  };

  // Reusable 1–10 score row for Taste, Atmosphere, and Hospitality
  const renderScoreRow = (
    label: string,
    value: number,
    onSelect: (score: number) => void
  ) => (
    <View style={styles.categoryBlock}>
      <View style={styles.categoryLabelRow}>
        <Text style={styles.inputLabelTight}>{label}</Text>
        <Text style={styles.categoryValue}>{value}/10</Text>
      </View>
      <View style={styles.scoreGrid}>
        {SCORE_VALUES.map((num) => (
          <Pressable
            key={num}
            onPress={() => onSelect(num)}
            style={[
              styles.scoreButton,
              value === num && styles.scoreButtonActive,
            ]}
          >
            <Text
              style={[
                styles.scoreButtonText,
                value === num && styles.scoreButtonTextActive,
              ]}
            >
              {num}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  // Reusable renderer for a hosted dinner row (used for both Upcoming and Past)
  const renderHostedDinnerRow = (d: Dinner, isLast: boolean, isPast: boolean) => {
    const isToggling = togglingDinnerId === d.id;

    return (
      <View
        key={d.id}
        style={[styles.hostedBlock, isLast && styles.itemRowLast]}
      >
        <View style={styles.cardHeaderRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>{d.title}</Text>
            <Text style={styles.itemMeta}>
              {d.neighborhood}, {d.city} • {formatDate(d.starts_at)} •{' '}
              {formatTime(d.starts_at)}
            </Text>
            <Text style={styles.itemSubMeta}>
              {formatPrice(d.price_cents)} / seat • {d.seats_total} total seats
            </Text>
          </View>

          <View
            style={[
              styles.visibilityPill,
              d.published ? styles.visibilityLive : styles.visibilityHidden,
            ]}
          >
            <Text
              style={[
                styles.visibilityPillText,
                d.published ? styles.visibilityLiveText : styles.visibilityHiddenText,
              ]}
            >
              {isPast ? 'PAST' : d.published ? 'LIVE' : 'HIDDEN'}
            </Text>
          </View>
        </View>

        <View style={styles.hostActionsRow}>
          <Pressable
            style={styles.hostActionBtn}
            onPress={() => navigation.navigate('dinner-detail', { dinnerId: d.id })}
          >
            <Text style={styles.hostActionText}>View</Text>
          </Pressable>

          <Pressable
            style={[styles.hostActionBtn, styles.hostActionPrimary]}
            onPress={() => navigation.navigate('host', { dinnerId: d.id })}
          >
            <Text style={styles.hostActionPrimaryText}>Edit</Text>
          </Pressable>

          {!isPast && (
            <Pressable
              style={[styles.hostActionBtn, isToggling && styles.disabled]}
              onPress={() => handleTogglePublished(d)}
              disabled={isToggling}
            >
              <Text style={styles.hostActionText}>
                {isToggling ? '…' : d.published ? 'Hide' : 'Publish'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  if (authLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  // Signed-out view
  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <View style={styles.masthead}>
            <View style={styles.brandRow}>
              <Text style={styles.brandWordmark}>WeFeast!</Text>
              <View style={styles.brandDot} />
              <Text style={styles.brandTagline}>ACCOUNT</Text>
            </View>
          </View>

          <View style={styles.heroSection}>
            <Text style={styles.badge}>05 / ACCOUNT</Text>
            <Text style={styles.title}>Your kitchen & profile.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardHeading}>You’re not signed in</Text>
            <Text style={styles.mutedText}>
              Sign in or create an account to manage your profile, edit your hosted
              dinners, read host messages, and rate dinners you have attended.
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

  const initial = (displayName ?? user.email ?? 'W').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
      >
        {/* 1. Masthead */}
        <View style={styles.masthead}>
          <View style={styles.brandRow}>
            <Text style={styles.brandWordmark}>WeFeast!</Text>
            <View style={styles.brandDot} />
            <Text style={styles.brandTagline}>ACCOUNT</Text>
          </View>
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>SIGNED IN</Text>
          </View>
        </View>

        {/* 2. Profile Hero & Stats */}
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={styles.profileMeta}>
            <Text style={styles.badge}>05 / ACCOUNT</Text>
            <Text style={styles.title}>{displayName ?? 'Table Member'}</Text>
            <Text style={styles.mutedText}>{user.email}</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{upcomingBookings.length}</Text>
            <Text style={styles.statLabel}>UPCOMING</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{pastBookings.length}</Text>
            <Text style={styles.statLabel}>ATTENDED</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{hostedDinners.length}</Text>
            <Text style={styles.statLabel}>HOSTED</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{inbox.length}</Text>
            <Text style={styles.statLabel}>MESSAGES</Text>
          </View>
        </View>

        {/* Inline feedback banner */}
        {feedback && (
          <View
            style={[
              styles.banner,
              feedback.type === 'success' ? styles.successBanner : styles.errorBanner,
            ]}
          >
            <Text
              style={
                feedback.type === 'success' ? styles.successText : styles.errorText
              }
            >
              {feedback.text}
            </Text>
          </View>
        )}

        {/* 3. Dinners You're Hosting (Host Management) */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionLabel}>DINNERS YOU’RE HOSTING</Text>
            <Pressable onPress={() => navigation.navigate('host')}>
              <Text style={styles.inlineLink}>+ Host new →</Text>
            </Pressable>
          </View>

          {loadingActivity ? (
            <ActivityIndicator color={Colors.primary} style={{ marginVertical: 12 }} />
          ) : hostedDinners.length === 0 ? (
            <Text style={styles.mutedText}>
              You haven’t posted a dinner yet. Tap “+ Host new” to open your table.
            </Text>
          ) : (
            <>
              {upcomingHosted.length > 0 && (
                <View style={styles.subGroup}>
                  <Text style={styles.subGroupLabel}>
                    UPCOMING ({upcomingHosted.length})
                  </Text>
                  {upcomingHosted.map((d, idx) =>
                    renderHostedDinnerRow(d, idx === upcomingHosted.length - 1, false)
                  )}
                </View>
              )}

              {pastHosted.length > 0 && (
                <View
                  style={[
                    styles.subGroup,
                    upcomingHosted.length > 0 && styles.subGroupSpaced,
                  ]}
                >
                  <Text style={styles.subGroupLabel}>
                    PREVIOUSLY HOSTED ({pastHosted.length})
                  </Text>
                  {pastHosted.map((d, idx) =>
                    renderHostedDinnerRow(d, idx === pastHosted.length - 1, true)
                  )}
                </View>
              )}
            </>
          )}
        </View>

        {/* 4. Booked Dinners Snapshot */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionLabel}>UPCOMING DINNERS</Text>
            <Pressable onPress={() => navigation.navigate('bookings')}>
              <Text style={styles.inlineLink}>Manage all →</Text>
            </Pressable>
          </View>

          {loadingActivity ? (
            <ActivityIndicator color={Colors.primary} style={{ marginVertical: 12 }} />
          ) : upcomingBookings.length === 0 ? (
            <Text style={styles.mutedText}>
              No upcoming seats booked yet. Browse tables in Find a Table.
            </Text>
          ) : (
            upcomingBookings.map((b, idx) => (
              <Pressable
                key={b.id}
                style={[
                  styles.itemRow,
                  idx === upcomingBookings.length - 1 && styles.itemRowLast,
                ]}
                onPress={() => {
                  if (b.dinners?.id) {
                    navigation.navigate('dinner-detail', { dinnerId: b.dinners.id });
                  }
                }}
              >
                <View style={styles.flexOne}>
                  <Text style={styles.itemTitle}>
                    {b.dinners?.title ?? 'Dinner Table'}
                  </Text>
                  {b.dinners && (
                    <Text style={styles.itemMeta}>
                      {b.dinners.neighborhood} • {formatDate(b.dinners.starts_at)} •{' '}
                      {formatTime(b.dinners.starts_at)}
                    </Text>
                  )}
                  <Text style={styles.itemSubMeta}>
                    {b.seats} {b.seats === 1 ? 'seat' : 'seats'}
                    {b.dinners
                      ? ` • ${formatPrice(b.dinners.price_cents * b.seats)}`
                      : ''}
                  </Text>
                </View>
                <Text style={styles.menuArrow}>→</Text>
              </Pressable>
            ))
          )}
        </View>

        {/* 5. Messages Inbox (Replies from Hosts & Guests) */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>MESSAGES & HOST REPLIES</Text>

          {loadingActivity ? (
            <ActivityIndicator color={Colors.primary} style={{ marginVertical: 12 }} />
          ) : inbox.length === 0 ? (
            <Text style={styles.mutedText}>
              No messages yet. Ask a host about allergies, stairs, or arrival times on any
              dinner page.
            </Text>
          ) : (
            inbox.map((msg, idx) => (
              <Pressable
                key={msg.dinner_id}
                style={[
                  styles.itemRow,
                  idx === inbox.length - 1 && styles.itemRowLast,
                ]}
                onPress={() =>
                  navigation.navigate('dinner-detail', { dinnerId: msg.dinner_id })
                }
              >
                <View style={styles.flexOne}>
                  <View style={styles.messageHeaderRow}>
                    <Text style={styles.itemTitle}>{msg.dinner_title}</Text>
                    {!msg.is_from_me && (
                      <View style={styles.replyBadge}>
                        <Text style={styles.replyBadgeText}>REPLY</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.itemMeta} numberOfLines={2}>
                    <Text style={styles.senderName}>{msg.latest_sender}: </Text>
                    {msg.latest_body}
                  </Text>
                </View>
                <Text style={styles.menuArrow}>→</Text>
              </Pressable>
            ))
          )}
        </View>

        {/* 6. Rate Past Dinners (Taste, Atmosphere & Hospitality) */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>RATE DINNERS YOU’VE ATTENDED</Text>

          {loadingActivity ? (
            <ActivityIndicator color={Colors.primary} style={{ marginVertical: 12 }} />
          ) : pastBookings.length === 0 ? (
            <Text style={styles.mutedText}>
              Once a dinner date has passed, it will appear here so you can score Taste,
              Atmosphere, and Hospitality (1–10 each).
            </Text>
          ) : (
            pastBookings.map((b, idx) => {
              const dinnerId = b.dinner_id;
              const existing = ratingsByDinner[dinnerId];
              const isOpen = ratingDinnerId === dinnerId;
              const hasBreakdown =
                existing &&
                existing.taste_score !== null &&
                existing.atmosphere_score !== null &&
                existing.hospitality_score !== null;
              const displayAvg = hasBreakdown
                ? (
                    ((existing.taste_score ?? 0) +
                      (existing.atmosphere_score ?? 0) +
                      (existing.hospitality_score ?? 0)) /
                    3
                  ).toFixed(1)
                : existing?.score;

              return (
                <View
                  key={b.id}
                  style={[
                    styles.pastDinnerBlock,
                    idx === pastBookings.length - 1 && styles.itemRowLast,
                  ]}
                >
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.flexOne}>
                      <Text style={styles.itemTitle}>
                        {b.dinners?.title ?? 'Past Dinner'}
                      </Text>
                      {b.dinners && (
                        <Text style={styles.itemMeta}>
                          {formatDate(b.dinners.starts_at)} • Hosted by{' '}
                          {b.dinners.host_name}
                        </Text>
                      )}
                    </View>

                    {existing && !isOpen ? (
                      <View style={styles.scorePill}>
                        <Text style={styles.scorePillText}>{displayAvg}/10</Text>
                      </View>
                    ) : null}
                  </View>

                  {hasBreakdown && !isOpen ? (
                    <Text style={styles.breakdownText}>
                      Taste {existing.taste_score} • Atmosphere{' '}
                      {existing.atmosphere_score} • Hospitality{' '}
                      {existing.hospitality_score}
                    </Text>
                  ) : null}

                  {existing?.comment && !isOpen ? (
                    <Text style={styles.savedComment}>“{existing.comment}”</Text>
                  ) : null}

                  {isOpen ? (
                    <View style={styles.ratingComposer}>
                      <View style={styles.averagePreviewRow}>
                        <Text style={styles.averagePreviewLabel}>OVERALL AVERAGE</Text>
                        <View style={styles.scorePill}>
                          <Text style={styles.scorePillText}>{draftAverage}/10</Text>
                        </View>
                      </View>

                      {renderScoreRow('TASTE', draftTaste, setDraftTaste)}
                      {renderScoreRow('ATMOSPHERE', draftAtmosphere, setDraftAtmosphere)}
                      {renderScoreRow(
                        'HOSPITALITY',
                        draftHospitality,
                        setDraftHospitality
                      )}

                      <Text style={styles.inputLabel}>
                        NOTES ON THE EVENING (OPTIONAL)
                      </Text>
                      <TextInput
                        style={[styles.input, styles.multilineInput]}
                        placeholder="Food, atmosphere, host hospitality..."
                        placeholderTextColor={Colors.muted}
                        value={draftComment}
                        onChangeText={setDraftComment}
                        multiline
                      />

                      <View style={styles.ratingActionsRow}>
                        <Pressable
                          style={[
                            styles.primaryButton,
                            styles.flexOne,
                            { marginTop: 0 },
                            submittingRating && styles.disabled,
                          ]}
                          onPress={() => handleSubmitRating(dinnerId)}
                          disabled={submittingRating}
                        >
                          {submittingRating ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Text style={styles.primaryButtonText}>Save Rating</Text>
                          )}
                        </Pressable>
                        <Pressable
                          style={styles.secondaryButton}
                          onPress={() => setRatingDinnerId(null)}
                        >
                          <Text style={styles.secondaryButtonText}>Cancel</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => openRatingForm(dinnerId)}
                      style={styles.rateTrigger}
                    >
                      <Text style={styles.rateTriggerText}>
                        {existing ? 'Edit your rating' : 'Rate this dinner →'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })
          )}
        </View>

        {/* 7. Profile Details Card */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>PROFILE DETAILS</Text>

          <Text style={styles.inputLabel}>DISPLAY NAME</Text>
          <TextInput
            style={styles.input}
            value={nameInput}
            onChangeText={setNameInput}
            placeholder="Your name"
            placeholderTextColor={Colors.muted}
          />

          <Text style={styles.inputLabel}>EMAIL ADDRESS</Text>
          <View style={styles.readOnlyBox}>
            <Text style={styles.readOnlyText}>{user.email}</Text>
          </View>

          <Pressable
            style={[styles.primaryButton, saving && styles.disabled]}
            onPress={handleSaveProfile}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Save Changes</Text>
            )}
          </Pressable>
        </View>

        {/* 8. Payments & Payouts Placeholder */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>PAYMENTS & PAYOUTS</Text>
          <Text style={styles.mutedText}>
            Saved payment methods and host bank payouts (Stripe) will appear here once
            payments are connected.
          </Text>
        </View>

        {/* 9. Sign Out */}
        <Pressable
          style={[styles.signOutButton, signingOut && styles.disabled]}
          onPress={handleSignOut}
          disabled={signingOut}
        >
          {signingOut ? (
            <ActivityIndicator color={Colors.destructive} />
          ) : (
            <Text style={styles.signOutText}>Sign Out</Text>
          )}
        </Pressable>
      </ScrollView>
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
  },
  container: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'web' ? 24 : 12,
    paddingBottom: 60,
  },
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
  statusPill: {
    backgroundColor: Colors.successLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.success,
  },
  heroSection: {
    paddingTop: 24,
    paddingBottom: 16,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingTop: 24,
    paddingBottom: 16,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.primary,
  },
  profileMeta: {
    flex: 1,
  },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 4,
  },
  mutedText: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
    lineHeight: 19,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  statBox: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.foreground,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.muted,
    marginTop: 2,
  },
  banner: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
    borderWidth: 1,
  },
  successBanner: {
    backgroundColor: Colors.successLight,
    borderColor: '#BBF7D0',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  successText: {
    color: Colors.success,
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: Colors.destructive,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardHeading: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.foreground,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.primary,
    marginBottom: 10,
  },
  inlineLink: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
    marginBottom: 10,
  },
  subGroup: {
    marginTop: 2,
  },
  subGroupSpaced: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  subGroupLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
    marginBottom: 6,
  },
  hostedBlock: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  visibilityPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  visibilityLive: {
    backgroundColor: Colors.successLight,
  },
  visibilityHidden: {
    backgroundColor: Colors.raise,
  },
  visibilityPillText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  visibilityLiveText: {
    color: Colors.success,
  },
  visibilityHiddenText: {
    color: Colors.muted,
  },
  hostActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  hostActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  hostActionPrimary: {
    backgroundColor: Colors.primaryLight,
    borderColor: Colors.primary,
  },
  hostActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.foreground,
  },
  hostActionPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  itemRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.foreground,
  },
  itemMeta: {
    fontSize: 12,
    color: Colors.muted,
    marginTop: 2,
  },
  itemSubMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.foreground,
    marginTop: 3,
  },
  senderName: {
    fontWeight: '700',
    color: Colors.foreground,
  },
  messageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  replyBadge: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  replyBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.primary,
  },
  menuArrow: {
    fontSize: 15,
    color: Colors.primary,
    fontWeight: '700',
  },
  pastDinnerBlock: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  scorePill: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  scorePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  breakdownText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.foreground,
    marginTop: 6,
  },
  savedComment: {
    fontSize: 13,
    fontStyle: 'italic',
    color: Colors.muted,
    marginTop: 4,
  },
  rateTrigger: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  rateTriggerText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  ratingComposer: {
    marginTop: 10,
    padding: 12,
    backgroundColor: Colors.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  averagePreviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  averagePreviewLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
  categoryBlock: {
    marginBottom: 10,
  },
  categoryLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  categoryValue: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  inputLabelTight: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
  scoreGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  scoreButton: {
    width: 34,
    height: 34,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreButtonActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  scoreButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.foreground,
  },
  scoreButtonTextActive: {
    color: '#FFFFFF',
  },
  ratingActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    color: Colors.foreground,
  },
  multilineInput: {
    height: 68,
    paddingTop: 10,
    paddingBottom: 10,
    textAlignVertical: 'top',
  },
  readOnlyBox: {
    backgroundColor: Colors.raise,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    justifyContent: 'center',
  },
  readOnlyText: {
    fontSize: 14,
    color: Colors.muted,
  },
  primaryButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.muted,
  },
  signOutButton: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  signOutText: {
    color: Colors.destructive,
    fontSize: 14,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
});