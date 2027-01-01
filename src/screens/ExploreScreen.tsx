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
} from 'react-native';
import { DinnerCard } from '../components/DinnerCard';
import { listDinners, PRICE_BANDS, type Dinner } from '../lib/dinners';
import { Colors } from '../constants/themes';

export function ExploreScreen() {
  const [dinners, setDinners] = useState<Dinner[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [place, setPlace] = useState('');
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [selectedBand, setSelectedBand] = useState<string | null>(null);
  const [wineOnly, setWineOnly] = useState(false);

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

  const onRefresh = () => {
    setRefreshing(true);
    fetchDinners();
  };

  const cuisines = useMemo(
    () => Array.from(new Set(dinners.map((d) => d.cuisine))).sort(),
    [dinners]
  );

  const filteredDinners = useMemo(() => {
    return dinners.filter((d) => {
      if (selectedCuisine && d.cuisine !== selectedCuisine) return false;
      if (searchQuery && !d.cuisine.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      if (place) {
        const needle = place.toLowerCase();
        if (!d.neighborhood.toLowerCase().includes(needle) && !d.city.toLowerCase().includes(needle)) {
          return false;
        }
      }
      if (selectedBand) {
        const rule = PRICE_BANDS.find((b) => b.id === selectedBand);
        if (rule && !rule.test(d.price_cents)) return false;
      }
      if (wineOnly && d.drinks !== 'wine_included') return false;
      return true;
    });
  }, [dinners, selectedCuisine, searchQuery, place, selectedBand, wineOnly]);

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      <Text style={styles.subheading}>WEFEAST! • COMMODORE CLUBS & SUPPER PARTIES</Text>
      <Text style={styles.heading}>A seat at someone's table, once a month.</Text>
      <Text style={styles.caption}>
        Passionate cooks open their kitchens for one night. Book a seat at a set menu, meet the host, eat properly.
      </Text>

      {/* Search Inputs */}
      <View style={styles.searchBarContainer}>
        <TextInput
          placeholder="Cuisine (e.g. Persian, Cantonese)"
          placeholderTextColor={Colors.muted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={styles.searchInput}
        />
        <View style={styles.searchDivider} />
        <TextInput
          placeholder="Neighborhood (e.g. Hackney, Soho)"
          placeholderTextColor={Colors.muted}
          value={place}
          onChangeText={setPlace}
          style={styles.searchInput}
        />
      </View>

      {/* Filter Chips Horizontal Scroll */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
        <Pressable
          onPress={() => setSelectedCuisine(null)}
          style={[styles.chip, selectedCuisine === null && styles.chipActive]}
        >
          <Text style={[styles.chipText, selectedCuisine === null && styles.chipTextActive]}>All Cuisines</Text>
        </Pressable>

        {cuisines.map((c) => (
          <Pressable
            key={c}
            onPress={() => setSelectedCuisine(selectedCuisine === c ? null : c)}
            style={[styles.chip, selectedCuisine === c && styles.chipActive]}
          >
            <Text style={[styles.chipText, selectedCuisine === c && styles.chipTextActive]}>{c}</Text>
          </Pressable>
        ))}

        <View style={styles.chipSeparator} />

        {PRICE_BANDS.map((b) => (
          <Pressable
            key={b.id}
            onPress={() => setSelectedBand(selectedBand === b.id ? null : b.id)}
            style={[styles.chip, selectedBand === b.id && styles.chipActive]}
          >
            <Text style={[styles.chipText, selectedBand === b.id && styles.chipTextActive]}>{b.label}</Text>
          </Pressable>
        ))}

        <Pressable
          onPress={() => setWineOnly(!wineOnly)}
          style={[styles.chip, wineOnly && styles.chipActive]}
        >
          <Text style={[styles.chipText, wineOnly && styles.chipTextActive]}>Wine Included</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.metaRow}>
        <Text style={styles.resultsCount}>
          {loading ? 'LOOKING FOR FEASTS...' : `${filteredDinners.length} TABLES AVAILABLE`}
        </Text>
      </View>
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
          data={filteredDinners}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <DinnerCard dinner={item} />}
          ListHeaderComponent={renderHeader}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No tables match that search.</Text>
              <Text style={styles.emptySubtitle}>Try resetting cuisine or neighborhood filters.</Text>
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
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  headerContainer: {
    paddingTop: 16,
    paddingBottom: 16,
  },
  subheading: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 6,
    lineHeight: 34,
  },
  caption: {
    fontSize: 14,
    color: Colors.muted,
    marginTop: 6,
    lineHeight: 20,
  },
  searchBarContainer: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 18,
    overflow: 'hidden',
  },
  searchInput: {
    height: 44,
    paddingHorizontal: 14,
    fontSize: 14,
    color: Colors.foreground,
  },
  searchDivider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  chipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: Colors.muted,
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
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  resultsCount: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
  emptyContainer: {
    backgroundColor: Colors.card,
    padding: 24,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.foreground,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
  },
});