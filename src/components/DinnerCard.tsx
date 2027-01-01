import React from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { formatDate, formatPrice, formatTime, seatsLeft, type Dinner } from '../lib/dinners';

interface DinnerCardProps {
  dinner: Dinner;
}

export function DinnerCard({ dinner }: DinnerCardProps) {
  const navigation = useNavigation<any>();
  const left = seatsLeft(dinner);
  const heroImage = dinner.images && dinner.images.length > 0 ? dinner.images[0] : null;

  const handlePress = () => {
    // Navigates to your dinner detail screen, passing the dinnerId as a route parameter
    navigation.navigate('dinner-detail', { dinnerId: dinner.id });
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.cardContainer,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${dinner.title}, ${dinner.cuisine} cuisine in ${dinner.neighborhood}`}
    >
      {/* 1. Hero Image Container */}
      <View style={styles.imageWrapper}>
        {heroImage ? (
          <Image
            source={{ uri: heroImage }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Text style={styles.placeholderText}>NO PHOTO YET</Text>
          </View>
        )}

        {/* Cuisine Tag (Top Left Badge) */}
        <View style={styles.cuisineBadge}>
          <Text style={styles.cuisineText}>{dinner.cuisine.toUpperCase()}</Text>
        </View>

        {/* Seat Availability Badge (Top Right Badge) */}
        <View style={styles.seatsBadge}>
          <Text
            style={[
              styles.seatsText,
              left <= 4 ? styles.seatsLowText : styles.seatsNormalText,
            ]}
          >
            {left === 0 ? 'FULL TABLE' : `${left} SEATS LEFT`}
          </Text>
        </View>
      </View>

      {/* 2. Card Content */}
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.title} numberOfLines={1}>
            {dinner.title}
          </Text>
          {dinner.rating != null && (
            <Text style={styles.rating}>{dinner.rating.toFixed(1)}</Text>
          )}
        </View>

        <Text style={styles.metaText} numberOfLines={1}>
          {dinner.neighborhood} • {formatDate(dinner.starts_at)} • {formatTime(dinner.starts_at)}
        </Text>

        {/* 3. Card Footer (Price & Action) */}
        <View style={styles.footerRow}>
          <View style={styles.priceContainer}>
            <Text style={styles.priceValue}>{formatPrice(dinner.price_cents)}</Text>
            <Text style={styles.priceUnit}> / seat</Text>
          </View>

          <Text style={styles.viewText}>View →</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF', // Pure white card surface
    borderWidth: 1,
    borderColor: '#E7E5E4',     // Warm subtle border
    borderRadius: 8,
    marginBottom: 16,
    overflow: 'hidden',
    // Mobile shadow / elevation
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.995 }],
  },
  imageWrapper: {
    width: '100%',
    height: 200,
    position: 'relative',
    backgroundColor: '#F5F3EF',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F3EF',
  },
  placeholderText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#78716C',
    letterSpacing: 1.2,
  },
  cuisineBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(251, 249, 245, 0.92)', // Linen translucent
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  cuisineText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1C1917',
    letterSpacing: 1,
  },
  seatsBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(251, 249, 245, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  seatsText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  seatsNormalText: {
    color: '#1C1917',
  },
  seatsLowText: {
    color: '#E8590C', // Terracotta accent for urgency
  },
  content: {
    padding: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1C1917', // Espresso
    flex: 1,
  },
  rating: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78716C',
  },
  metaText: {
    marginTop: 4,
    fontSize: 13,
    color: '#78716C', // Warm muted gray
  },
  footerRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F5F3EF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1917',
  },
  priceUnit: {
    fontSize: 12,
    color: '#78716C',
  },
  viewText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#E8590C', // Terracotta CTA
  },
});