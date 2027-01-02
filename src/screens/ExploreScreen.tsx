import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { DinnerCard } from '../components/DinnerCard';
import { listDinners, PRICE_BANDS, type Dinner } from '../lib/dinners';
import { Colors } from '../constants/theme';

export function ExploreScreen() {
  // Screen width lets us adapt columns and layout between phone, tablet, and desktop web
  const { width } = useWindowDimensions();
  const isTablet = width >= 680;
  const isDesktop = width >= 1024;
  const numColumns = isDesktop ? 3 : isTablet ? 2 : 1;

  // Data fetching state
  const [dinners, setDinners] = useState<Dinner[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [place, setPlace] = useState('');
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [selectedBand, setSelectedBand] = useState<string | null>(null);
  const [wineOnly, setWineOnly] = useState(false);

  // Load published dinners from Supabase
  const fetchDinners = useCallback(async () => {
    try {
      const data = await listDinners();
      setDinners(data);
    } catch (error) {
      console.error('Failed to load dinners', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDinners();
  }, [fetchDinners]);

  // Pull-to-refresh handler for mobile
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchDinners();
  }, [fetchDinners]);

  // Derive sorted unique cuisines from the loaded dinners
  const cuisines = useMemo(
    () => Array.from(new Set(dinners.map((d) => d.cuisine))).sort(),
    [dinners]
  );

  // Track whether any filter is active so we can show a Reset button
  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      place.trim() ||
      selectedCuisine ||
      selectedBand ||
      wineOnly
  );

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setPlace('');
    setSelectedCuisine(null);
    setSelectedBand(null);
    setWineOnly(false);
  }, []);

  // Filter the dinners list based on every active control
  const filteredDinners = useMemo(() => {
    return dinners.filter((d) => {
      if (selectedCuisine && d.cuisine !== selectedCuisine) return false;
      if (searchQuery.trim()) {
        const needle = searchQuery.toLowerCase();
        const matchesCuisine = d.cuisine.toLowerCase().includes(needle);
        const matchesTitle = d.title.toLowerCase().includes(needle);
        if (!matchesCuisine && !matchesTitle) return false;
      }
      if (place.trim()) {
        const needle = place.toLowerCase();
        const matchesNeighborhood = d.neighborhood.toLowerCase().includes(needle);
        const matchesCity = d.city.toLowerCase().includes(needle);
        if (!matchesNeighborhood && !matchesCity) return false;
      }
      if (selectedBand) {
        const rule = PRICE_BANDS.find((b) => b.id === selectedBand);
        if (rule && !rule.test(d.price_cents)) return false;
      }
      if (wineOnly && d.drinks !== 'wine_included') return false;
      return true;
    });
  }, [dinners, selectedCuisine, searchQuery, place, selectedBand, wineOnly]);

  // Memoized header element prevents TextInput focus loss when typing
  const headerElement = useMemo(
    () => (
      <View style={styles.headerWrapper}>
        {/* 1. Brand Masthead Bar */}
        <View style={styles.masthead}>
          <View style={styles.brandRow}>
            <Text style={styles.brandWordmark}>WeFeast!</Text>
            <View style={styles.brandDot} />
            <Text style={styles.brandTagline}>SUPPER CLUBS & HOME TABLES</Text>
          </View>
          <View style={styles.livePill}>
            <Text style={styles.livePillText}>
              {loading ? 'LOADING' : `${dinners.length} LIVE`}
            </Text>
          </View>
        </View>

        {/* 2. Hero Editorial Section */}
        <View style={styles.heroSection}>
          <Text style={styles.heroEyebrow}>01 / FIND A TABLE</Text>
          <Text style={[styles.heading, isTablet && styles.headingWide]}>
            A seat at someone’s table, once a month.
          </Text>
          <Text style={[styles.caption, isTablet && styles.captionWide]}>
            Home cooks open their kitchens for one night. Book a seat at a set
            menu, meet the host, and eat properly.
          </Text>
        </View>

        {/* 3. Structured Search & Filter Panel */}
        <View style={styles.filterPanel}>
          {/* Search inputs stack on mobile and sit side-by-side on tablet/web */}
          <View style={[styles.searchRow, isTablet && styles.searchRowWide]}>
            <View style={[styles.inputGroup, isTablet && styles.inputGroupHalf]}>
              <Text style={styles.inputLabel}>DISH OR CUISINE</Text>
              <TextInput
                placeholder="e.g. Persian, Cantonese, Dumplings"
                placeholderTextColor={Colors.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>

            <View
              style={isTablet ? styles.verticalDivider : styles.horizontalDivider}
            />

            <View style={[styles.inputGroup, isTablet && styles.inputGroupHalf]}>
              <Text style={styles.inputLabel}>NEIGHBOURHOOD OR CITY</Text>
              <TextInput
                placeholder="e.g. Hackney, Soho, London"
                placeholderTextColor={Colors.muted}
                value={place}
                onChangeText={setPlace}
                style={styles.searchInput}
                autoCorrect={false}
              />
            </View>
          </View>

          <View style={styles.panelDivider} />

          {/* Filter Chips Row */}
          <View style={styles.chipsSection}>
            <Text style={styles.filterSectionLabel}>FILTER BY</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
            >
              <Pressable
                onPress={() => setSelectedCuisine(null)}
                style={[styles.chip, selectedCuisine === null && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    selectedCuisine === null && styles.chipTextActive,
                  ]}
                >
                  All Cuisines
                </Text>
              </Pressable>

              {cuisines.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setSelectedCuisine(selectedCuisine === c ? null : c)}
                  style={[styles.chip, selectedCuisine === c && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedCuisine === c && styles.chipTextActive,
                    ]}
                  >
                    {c}
                  </Text>
                </Pressable>
              ))}

              <View style={styles.chipSeparator} />

              {PRICE_BANDS.map((b) => (
                <Pressable
                  key={b.id}
                  onPress={() => setSelectedBand(selectedBand === b.id ? null : b.id)}
                  style={[styles.chip, selectedBand === b.id && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedBand === b.id && styles.chipTextActive,
                    ]}
                  >
                    {b.label}
                  </Text>
                </Pressable>
              ))}

              <Pressable
                onPress={() => setWineOnly((prev) => !prev)}
                style={[styles.chip, wineOnly && styles.chipActive]}
              >
                <Text style={[styles.chipText, wineOnly && styles.chipTextActive]}>
                  Wine Included
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>

        {/* 4. Feed Section Divider & Results Bar */}
        <View style={styles.resultsBar}>
          <Text style={styles.resultsCount}>
            {loading
              ? 'LOOKING FOR FEASTS...'
              : `${filteredDinners.length} ${
                  filteredDinners.length === 1 ? 'TABLE' : 'TABLES'
                } AVAILABLE`}
          </Text>

          {hasActiveFilters && (
            <Pressable onPress={resetFilters} style={styles.resetButton}>
              <Text style={styles.resetButtonText}>Reset filters</Text>
            </Pressable>
          )}
        </View>
      </View>
    ),
    [
      loading,
      dinners.length,
      isTablet,
      searchQuery,
      place,
      cuisines,
      selectedCuisine,
      selectedBand,
      wineOnly,
      filteredDinners.length,
      hasActiveFilters,
      resetFilters,
    ]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Setting the tables…</Text>
        </View>
      ) : (
        <FlatList
          // Key changes with numColumns because React Native requires remounting when column count changes
          key={`grid-${numColumns}`}
          data={filteredDinners}
          keyExtractor={(item) => item.id}
          numColumns={numColumns}
          columnWrapperStyle={numColumns > 1 ? styles.columnWrapper : undefined}
          renderItem={({ item }) => (
            <View
              style={[
                styles.cardSlot,
                numColumns > 1 && { flex: 1 / numColumns },
              ]}
            >
              <DinnerCard dinner={item} />
            </View>
          )}
          ListHeaderComponent={headerElement}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyEyebrow}>NO MATCHES</Text>
              <Text style={styles.emptyTitle}>No tables match that search.</Text>
              <Text style={styles.emptySubtitle}>
                Try broadening your cuisine, price band, or neighbourhood filters.
              </Text>
              {hasActiveFilters && (
                <Pressable onPress={resetFilters} style={styles.emptyResetButton}>
                  <Text style={styles.emptyResetText}>Show all tables</Text>
                </Pressable>
              )}
            </View>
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
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: Colors.muted,
    letterSpacing: 0.4,
  },
  // Centers content with comfortable margins on wide web screens
  listContent: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 48,
  },
  headerWrapper: {
    paddingTop: Platform.OS === 'web' ? 24 : 12,
    paddingBottom: 16,
  },

  // 1. Masthead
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
    flexShrink: 1,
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
  livePill: {
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  livePillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.primary,
  },

  // 2. Hero
  heroSection: {
    paddingTop: 24,
    paddingBottom: 20,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: Colors.primary,
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 8,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  headingWide: {
    fontSize: 38,
    lineHeight: 44,
    maxWidth: 680,
  },
  caption: {
    fontSize: 14,
    color: Colors.muted,
    marginTop: 10,
    lineHeight: 22,
  },
  captionWide: {
    fontSize: 15,
    maxWidth: 600,
  },

  // 3. Filter Panel Card
  filterPanel: {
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
  searchRow: {
    flexDirection: 'column',
  },
  searchRowWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  inputGroup: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inputGroupHalf: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
    marginBottom: 4,
  },
  searchInput: {
    height: 36,
    fontSize: 14,
    color: Colors.foreground,
    padding: 0,
  },
  horizontalDivider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  verticalDivider: {
    width: 1,
    backgroundColor: Colors.border,
  },
  panelDivider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  chipsSection: {
    paddingTop: 10,
    paddingBottom: 12,
    paddingHorizontal: 14,
    backgroundColor: Colors.raise,
  },
  filterSectionLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
    marginBottom: 8,
  },
  chipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.foreground,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  chipSeparator: {
    width: 1,
    height: 20,
    backgroundColor: Colors.border,
    marginHorizontal: 4,
  },

  // 4. Results Bar
  resultsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  resultsCount: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
  },
  resetButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: Colors.primaryLight,
  },
  resetButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },

  // Grid Card Slots
  columnWrapper: {
    gap: 16,
  },
  cardSlot: {
    flex: 1,
  },

  // Empty State
  emptyContainer: {
    backgroundColor: Colors.card,
    padding: 32,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    marginTop: 12,
  },
  emptyEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: Colors.primary,
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.foreground,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 360,
  },
  emptyResetButton: {
    marginTop: 16,
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 6,
  },
  emptyResetText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});