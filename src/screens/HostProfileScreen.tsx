import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import {
  formatDate,
  formatTime,
  formatPrice,
  seatsLeft,
  type Dinner,
} from '../lib/dinners';
import { Colors } from '../constants/theme';

// Shape of a rating row returned from Supabase's `dinner_ratings` table
type HostDinnerRating = {
  id: string;
  dinner_id: string;
  score: number;
  taste_score: number | null;
  atmosphere_score: number | null;
  hospitality_score: number | null;
  comment: string | null;
  created_at: string;
};

export function HostProfileScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { hostId, hostName: initialHostName } = route.params ?? {};
  const { width } = useWindowDimensions();

  // Responsive layout breakpoints matching the rest of WeFeast!
  const isTablet = width >= 680;
  const isWide = width >= 960;

  // Data & loading state
  const [dinners, setDinners] = useState<Dinner[]>([]);
  const [ratings, setRatings] = useState<HostDinnerRating[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Loads all dinners by this host, then fetches all ratings tied to those dinners
  const fetchHostProfile = useCallback(async () => {
    if (!hostId) {
      setErrorMsg('No host specified.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorMsg(null);

      // 1. Fetch every dinner hosted by this host, newest date first
      const { data: dinnerRows, error: dinnerErr } = await supabase
        .from('dinners')
        .select('*')
        .eq('host_id', hostId)
        .order('starts_at', { ascending: false });

      if (dinnerErr) throw dinnerErr;

      const hostDinners = (dinnerRows ?? []) as Dinner[];
      setDinners(hostDinners);

      // 2. If this host has dinners, load all ratings across all of their dinner IDs
      const dinnerIds = hostDinners.map((d) => d.id);
      if (dinnerIds.length === 0) {
        setRatings([]);
        return;
      }

      const { data: ratingRows, error: ratingErr } = await supabase
        .from('dinner_ratings')
        .select(
          'id, dinner_id, score, taste_score, atmosphere_score, hospitality_score, comment, created_at'
        )
        .in('dinner_id', dinnerIds)
        .order('created_at', { ascending: false });

      if (ratingErr) throw ratingErr;
      setRatings((ratingRows ?? []) as HostDinnerRating[]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not load host profile.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hostId]);

  useEffect(() => {
    fetchHostProfile();
  }, [fetchHostProfile]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchHostProfile();
  }, [fetchHostProfile]);

  // Extract the host's display name, bio, and avatar from their most recent dinner
  const hostInfo = useMemo(() => {
    const latest = dinners[0];
    return {
      name: latest?.host_name || initialHostName || 'WeFeast! Host',
      bio: latest?.host_bio || null,
      avatarUrl: latest?.host_avatar_url || null,
      city: latest?.city || null,
      neighborhood: latest?.neighborhood || null,
    };
  }, [dinners, initialHostName]);

  // Split dinners into Upcoming (published & in the future) vs Past (already happened)
  const { upcomingDinners, pastDinners } = useMemo(() => {
    const now = Date.now();
    const upcoming: Dinner[] = [];
    const past: Dinner[] = [];

    for (const d of dinners) {
      const startsAtMs = new Date(d.starts_at).getTime();
      if (!Number.isNaN(startsAtMs) && startsAtMs < now) {
        past.push(d);
      } else if (d.published) {
        upcoming.push(d);
      }
    }

    // Sort upcoming soonest-first so diners see the next available date at the top
    upcoming.sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    );

    return { upcomingDinners: upcoming, pastDinners: past };
  }, [dinners]);

  // Calculate aggregate Taste, Atmosphere, Hospitality, and Overall scores across all reviews
  const stats = useMemo(() => {
    if (ratings.length === 0) {
      return {
        reviewCount: 0,
        overallAvg: null as string | null,
        tasteAvg: null as number | null,
        atmosphereAvg: null as number | null,
        hospitalityAvg: null as number | null,
      };
    }

    let tasteSum = 0;
    let tasteCount = 0;
    let atmosphereSum = 0;
    let atmosphereCount = 0;
    let hospitalitySum = 0;
    let hospitalityCount = 0;
    let overallSum = 0;

    for (const r of ratings) {
      const hasAllThree =
        r.taste_score !== null &&
        r.atmosphere_score !== null &&
        r.hospitality_score !== null;

      if (r.taste_score !== null) {
        tasteSum += r.taste_score;
        tasteCount += 1;
      }
      if (r.atmosphere_score !== null) {
        atmosphereSum += r.atmosphere_score;
        atmosphereCount += 1;
      }
      if (r.hospitality_score !== null) {
        hospitalitySum += r.hospitality_score;
        hospitalityCount += 1;
      }

      // Use exact 3-category mean when available, otherwise fall back to legacy `score`
      const rowAvg = hasAllThree
        ? ((r.taste_score ?? 0) +
            (r.atmosphere_score ?? 0) +
            (r.hospitality_score ?? 0)) /
          3
        : r.score;

      overallSum += rowAvg;
    }

    return {
      reviewCount: ratings.length,
      overallAvg: (overallSum / ratings.length).toFixed(1),
      tasteAvg: tasteCount > 0 ? tasteSum / tasteCount : null,
      atmosphereAvg: atmosphereCount > 0 ? atmosphereSum / atmosphereCount : null,
      hospitalityAvg: hospitalityCount > 0 ? hospitalitySum / hospitalityCount : null,
    };
  }, [ratings]);

  // Group ratings by dinner_id so each past dinner card can display its own reviews
  const ratingsByDinner = useMemo(() => {
    const grouped: Record<string, HostDinnerRating[]> = {};
    for (const r of ratings) {
      if (!grouped[r.dinner_id]) grouped[r.dinner_id] = [];
      grouped[r.dinner_id].push(r);
    }
    return grouped;
  }, [ratings]);

  // Renders one category bar (Taste, Atmosphere, or Hospitality) out of 10
  const renderCategoryBar = (label: string, value: number | null) => {
    const percentage = value !== null ? Math.min(100, Math.max(0, (value / 10) * 100)) : 0;

    return (
      <View style={styles.barRow}>
        <View style={styles.barLabelRow}>
          <Text style={styles.barLabel}>{label}</Text>
          <Text style={styles.barScore}>
            {value !== null ? `${value.toFixed(1)} / 10` : '—'}
          </Text>
        </View>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${percentage}%` }]} />
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading host profile…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMsg) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <View style={styles.errorCard}>
            <Text style={styles.eyebrow}>HOST PROFILE</Text>
            <Text style={styles.errorTitle}>{errorMsg}</Text>
            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.primaryButtonText}>Go Back</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const initial = hostInfo.name.charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
      >
        {/* 1. Host Identity Header */}
        <View style={styles.hostHeroCard}>
          <View style={styles.hostTopRow}>
            {hostInfo.avatarUrl ? (
              <Image
                source={{ uri: hostInfo.avatarUrl }}
                style={styles.avatar}
              />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarInitial}>{initial}</Text>
              </View>
            )}

            <View style={styles.flexOne}>
              <Text style={styles.eyebrow}>VERIFIED TABLE HOST</Text>
              <Text style={[styles.hostName, isTablet && styles.hostNameWide]}>
                {hostInfo.name}
              </Text>
              {hostInfo.neighborhood && hostInfo.city ? (
                <Text style={styles.hostLocation}>
                  {hostInfo.neighborhood}, {hostInfo.city} • {dinners.length}{' '}
                  {dinners.length === 1 ? 'table' : 'tables'} hosted
                </Text>
              ) : null}
            </View>

            {/* Overall Score Badge */}
            <View style={styles.overallScoreBox}>
              <Text style={styles.overallScoreNumber}>
                {stats.overallAvg ?? 'NEW'}
              </Text>
              <Text style={styles.overallScoreCaption}>
                {stats.reviewCount === 0
                  ? 'NO RATINGS'
                  : `/ 10 (${stats.reviewCount})`}
              </Text>
            </View>
          </View>

          {hostInfo.bio ? (
            <Text style={styles.hostBio}>{hostInfo.bio}</Text>
          ) : null}
        </View>

        {/* 2. Main Responsive Grid: Ratings Breakdown (left) + Dinners & Reviews (right) */}
        <View style={[styles.layoutGrid, isWide && styles.layoutGridWide]}>
          {/* Left Column: Taste, Atmosphere & Hospitality Breakdown */}
          <View style={[styles.sidebarColumn, isWide && styles.sidebarColumnWide]}>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardStep}>01</Text>
                <Text style={styles.cardTitle}>HOST RATINGS</Text>
              </View>

              <View style={styles.cardBody}>
                {stats.reviewCount === 0 ? (
                  <Text style={styles.mutedText}>
                    No diner scores yet. Ratings for Taste, Atmosphere, and
                    Hospitality will appear here after guests attend a table.
                  </Text>
                ) : (
                  <>
                    <Text style={styles.ratingSummaryNote}>
                      Averaged from {stats.reviewCount}{' '}
                      {stats.reviewCount === 1 ? 'guest review' : 'guest reviews'}{' '}
                      across all tables.
                    </Text>

                    {renderCategoryBar('TASTE', stats.tasteAvg)}
                    {renderCategoryBar('ATMOSPHERE', stats.atmosphereAvg)}
                    {renderCategoryBar('HOSPITALITY', stats.hospitalityAvg)}
                  </>
                )}
              </View>
            </View>
          </View>

          {/* Right Column: Upcoming Tables + Previous Dinners & Reviews */}
          <View style={styles.mainColumn}>
            {/* Section 02: Upcoming Tables */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardStep}>02</Text>
                <Text style={styles.cardTitle}>
                  UPCOMING TABLES ({upcomingDinners.length})
                </Text>
              </View>

              <View style={styles.cardBody}>
                {upcomingDinners.length === 0 ? (
                  <Text style={styles.mutedText}>
                    No upcoming tables open right now. Check back soon for the next
                    supper date.
                  </Text>
                ) : (
                  upcomingDinners.map((d, idx) => {
                    const left = seatsLeft(d);
                    return (
                      <Pressable
                        key={d.id}
                        style={[
                          styles.dinnerRow,
                          idx === upcomingDinners.length - 1 && styles.rowLast,
                        ]}
                        onPress={() =>
                          navigation.navigate('dinner-detail', { dinnerId: d.id })
                        }
                      >
                        {d.images?.[0] ? (
                          <Image
                            source={{ uri: d.images[0] }}
                            style={styles.dinnerThumb}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={[styles.dinnerThumb, styles.thumbFallback]}>
                            <Text style={styles.thumbFallbackText}>WF</Text>
                          </View>
                        )}

                        <View style={styles.flexOne}>
                          <Text style={styles.dinnerTitle}>{d.title}</Text>
                          <Text style={styles.dinnerMeta}>
                            {d.cuisine} • {formatDate(d.starts_at)} •{' '}
                            {formatTime(d.starts_at)}
                          </Text>
                          <Text style={styles.dinnerPrice}>
                            {formatPrice(d.price_cents)} / seat •{' '}
                            {left === 0 ? 'Sold out' : `${left} seats left`}
                          </Text>
                        </View>

                        <Text style={styles.arrowText}>→</Text>
                      </Pressable>
                    );
                  })
                )}
              </View>
            </View>

            {/* Section 03: Previous Dinners & Diner Reviews */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardStep}>03</Text>
                <Text style={styles.cardTitle}>
                  PREVIOUS DINNERS & REVIEWS ({pastDinners.length})
                </Text>
              </View>

              <View style={styles.cardBody}>
                {pastDinners.length === 0 ? (
                  <Text style={styles.mutedText}>
                    No past dinners yet—this host’s upcoming table is their first!
                  </Text>
                ) : (
                  pastDinners.map((d, idx) => {
                    const dinnerReviews = ratingsByDinner[d.id] ?? [];
                    const dinnerAvg =
                      dinnerReviews.length > 0
                        ? (
                            dinnerReviews.reduce((acc, r) => {
                              const hasThree =
                                r.taste_score !== null &&
                                r.atmosphere_score !== null &&
                                r.hospitality_score !== null;
                              const val = hasThree
                                ? ((r.taste_score ?? 0) +
                                    (r.atmosphere_score ?? 0) +
                                    (r.hospitality_score ?? 0)) /
                                  3
                                : r.score;
                              return acc + val;
                            }, 0) / dinnerReviews.length
                          ).toFixed(1)
                        : null;

                    return (
                      <View
                        key={d.id}
                        style={[
                          styles.pastDinnerCard,
                          idx === pastDinners.length - 1 && styles.rowLast,
                        ]}
                      >
                        <Pressable
                          style={styles.pastDinnerHeader}
                          onPress={() =>
                            navigation.navigate('dinner-detail', { dinnerId: d.id })
                          }
                        >
                          {d.images?.[0] ? (
                            <Image
                              source={{ uri: d.images[0] }}
                              style={styles.dinnerThumb}
                              resizeMode="cover"
                            />
                          ) : (
                            <View style={[styles.dinnerThumb, styles.thumbFallback]}>
                              <Text style={styles.thumbFallbackText}>WF</Text>
                            </View>
                          )}

                          <View style={styles.flexOne}>
                            <Text style={styles.dinnerTitle}>{d.title}</Text>
                            <Text style={styles.dinnerMeta}>
                              {d.cuisine} • {formatDate(d.starts_at)} •{' '}
                              {d.neighborhood}
                            </Text>
                          </View>

                          {dinnerAvg ? (
                            <View style={styles.scorePill}>
                              <Text style={styles.scorePillText}>
                                {dinnerAvg}/10
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>

                        {/* Guest Reviews for this specific dinner */}
                        {dinnerReviews.length > 0 ? (
                          <View style={styles.reviewsList}>
                            {dinnerReviews.map((rev) => {
                              const hasThree =
                                rev.taste_score !== null &&
                                rev.atmosphere_score !== null &&
                                rev.hospitality_score !== null;

                              return (
                                <View key={rev.id} style={styles.reviewBox}>
                                  {hasThree ? (
                                    <Text style={styles.reviewBreakdown}>
                                      Taste {rev.taste_score}/10 • Atmosphere{' '}
                                      {rev.atmosphere_score}/10 • Hospitality{' '}
                                      {rev.hospitality_score}/10
                                    </Text>
                                  ) : (
                                    <Text style={styles.reviewBreakdown}>
                                      Overall Score: {rev.score}/10
                                    </Text>
                                  )}

                                  {rev.comment ? (
                                    <Text style={styles.reviewComment}>
                                      “{rev.comment}”
                                    </Text>
                                  ) : null}
                                </View>
                              );
                            })}
                          </View>
                        ) : (
                          <Text style={styles.noReviewsYet}>
                            No written reviews for this evening yet.
                          </Text>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          </View>
        </View>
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
    padding: 20,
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
    paddingTop: Platform.OS === 'web' ? 24 : 12,
    paddingBottom: 60,
  },

  // Error card
  errorCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 8,
    textAlign: 'center',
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

  // 1. Host Hero Card
  hostHeroCard: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    marginBottom: 20,
    shadowColor: Colors.foreground,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  hostTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  avatarPlaceholder: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.primary,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  hostName: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 3,
  },
  hostNameWide: {
    fontSize: 28,
  },
  hostLocation: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 3,
  },
  overallScoreBox: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  overallScoreNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primary,
  },
  overallScoreCaption: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.muted,
    marginTop: 2,
  },
  hostBio: {
    fontSize: 14,
    color: Colors.foreground,
    lineHeight: 21,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.raise,
  },

  // 2. Responsive Layout Grid
  layoutGrid: {
    flexDirection: 'column',
    gap: 16,
  },
  layoutGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
  },
  sidebarColumn: {
    width: '100%',
  },
  sidebarColumnWide: {
    width: 320,
  },
  mainColumn: {
    flex: 1,
    gap: 16,
  },

  // Cards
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
  cardBody: {
    padding: 16,
  },
  mutedText: {
    fontSize: 13,
    color: Colors.muted,
    lineHeight: 19,
  },

  // Category Progress Bars
  ratingSummaryNote: {
    fontSize: 12,
    color: Colors.muted,
    marginBottom: 14,
  },
  barRow: {
    marginBottom: 14,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  barLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.foreground,
  },
  barScore: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  barTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: Colors.raise,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: Colors.primary,
  },

  // Upcoming & Past Dinner Rows
  dinnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  rowLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  dinnerThumb: {
    width: 64,
    height: 52,
    borderRadius: 8,
    backgroundColor: Colors.raise,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  thumbFallbackText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.muted,
  },
  dinnerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.foreground,
  },
  dinnerMeta: {
    fontSize: 12,
    color: Colors.muted,
    marginTop: 2,
  },
  dinnerPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
    marginTop: 3,
  },
  arrowText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.primary,
  },

  // Past Dinners & Reviews
  pastDinnerCard: {
    paddingBottom: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  pastDinnerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  reviewsList: {
    marginTop: 10,
    gap: 8,
  },
  reviewBox: {
    backgroundColor: Colors.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
  },
  reviewBreakdown: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.foreground,
  },
  reviewComment: {
    fontSize: 13,
    fontStyle: 'italic',
    color: Colors.muted,
    marginTop: 4,
    lineHeight: 18,
  },
  noReviewsYet: {
    fontSize: 12,
    fontStyle: 'italic',
    color: Colors.muted,
    marginTop: 8,
  },
});