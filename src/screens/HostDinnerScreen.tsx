import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  Image,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { Colors } from '../constants/theme';
import type { Course } from '../lib/dinners';

const DRINK_OPTIONS = [
  { id: 'byob', label: 'BYOB welcome' },
  { id: 'wine_included', label: 'Wine pairing included' },
  { id: 'none', label: 'No alcohol served' },
] as const;

// Common dinner start times for one-tap selection
const QUICK_TIMES = ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'] as const;

// Photo grid rules: minimum 3 required, up to 6 total slots
const MIN_PHOTOS = 3;
const MAX_PHOTOS = 6;

// Shape of a photo selected from the user's phone or computer before upload
type SelectedPhoto = {
  uri: string;
  mimeType: string;
  fileName: string;
};

// Auto-formats digits as DD/MM/YYYY while the host types
function formatDateInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

// Auto-formats digits as HH:MM (24-hour) while the host types
function formatTimeInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

// Parses DD/MM/YYYY + HH:MM into a real JS Date and rejects invalid calendar dates (e.g. 31/02/2027)
function parseUkDateTime(dateStr: string, timeStr: string): Date | null {
  const dateMatch = dateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const timeMatch = timeStr.trim().match(/^(\d{2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) return null;

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const year = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }

  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function HostDinnerScreen() {
  const navigation = useNavigation<any>();
  const { user, displayName } = useAuth();
  const { width } = useWindowDimensions();

  // Layout breakpoints matching ExploreScreen
  const isTablet = width >= 680;
  const isWide = width >= 960;

  // Core dinner details
  const [title, setTitle] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [description, setDescription] = useState('');
  const [priceGbp, setPriceGbp] = useState('35');
  const [seatsTotal, setSeatsTotal] = useState('8');

  // UK date & time fields (DD/MM/YYYY + HH:MM)
  const [dateInput, setDateInput] = useState('');
  const [timeInput, setTimeInput] = useState('19:30');

  // Drinks, inclusions, photos, and host story
  const [drinks, setDrinks] = useState<string>('byob');
  const [includesText, setIncludesText] = useState('');
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [hostBio, setHostBio] = useState('');

  // Dynamic course-by-course menu state
  const [courses, setCourses] = useState<Course[]>([
    { name: '', detail: '' },
    { name: '', detail: '' },
  ]);

  // Submission & inline feedback state
  const [loading, setLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add a blank course row
  const addCourse = () => {
    setCourses((prev) => [...prev, { name: '', detail: '' }]);
  };

  // Remove a course row by index
  const removeCourse = (index: number) => {
    setCourses((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Update either the dish name or detail for a specific course
  const updateCourse = (
    index: number,
    field: 'name' | 'detail',
    value: string
  ) => {
    setCourses((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  // Opens the phone's photo library (or browser file picker on Web)
  const pickImage = async () => {
    setFeedback(null);

    if (photos.length >= MAX_PHOTOS) return;

    // On iOS/Android, ask permission to access the photo library
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        setFeedback({
          type: 'error',
          text: 'Photo library permission is needed to upload dish photos.',
        });
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    const fallbackName = `photo-${Date.now()}.jpg`;
    const newPhoto: SelectedPhoto = {
      uri: asset.uri,
      mimeType: asset.mimeType || 'image/jpeg',
      fileName: asset.fileName || fallbackName,
    };

    setPhotos((prev) => [...prev, newPhoto].slice(0, MAX_PHOTOS));
  };

  // Remove a photo from the grid by index
  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Upload all chosen local images to the Supabase `dinner-photos` storage bucket
  const uploadPhotosToStorage = async (userId: string): Promise<string[]> => {
    const publicUrls: string[] = [];

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      setUploadStatus(`Uploading photo ${i + 1} of ${photos.length}…`);

      // Read file bytes as ArrayBuffer (works on iOS, Android, and Web)
      const response = await fetch(photo.uri);
      const arrayBuffer = await response.arrayBuffer();

      // Build a unique path inside the bucket grouped by host user ID
      const extMatch = photo.fileName.split('.').pop()?.toLowerCase();
      const ext =
        extMatch && ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(extMatch)
          ? extMatch
          : 'jpg';
      const filePath = `${userId}/${Date.now()}-${i}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('dinner-photos')
        .upload(filePath, arrayBuffer, {
          contentType: photo.mimeType,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Photo ${i + 1} upload failed: ${uploadError.message}`);
      }

      // Retrieve the public URL to store in dinners.images[]
      const { data: urlData } = supabase.storage
        .from('dinner-photos')
        .getPublicUrl(filePath);

      publicUrls.push(urlData.publicUrl);
    }

    return publicUrls;
  };

  // Derived values for the live preview / payout summary card
  const parsedPrice = Number(priceGbp);
  const parsedSeats = Number(seatsTotal);
  const validPrice = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0;
  const validSeats = Number.isFinite(parsedSeats) && parsedSeats > 0 ? Math.floor(parsedSeats) : 0;
  const grossTotal = validPrice * validSeats;
  const completedCourses = useMemo(
    () => courses.filter((c) => c.name.trim()).length,
    [courses]
  );

  // Validate form, upload photos, and insert the new dinner into Supabase
  const handlePublish = async () => {
    setFeedback(null);

    if (!user) {
      navigation.navigate('auth');
      return;
    }

    if (
      !title.trim() ||
      !cuisine.trim() ||
      !city.trim() ||
      !neighborhood.trim() ||
      !dateInput.trim() ||
      !timeInput.trim()
    ) {
      setFeedback({
        type: 'error',
        text: 'Please complete the title, cuisine, city, neighbourhood, date, and start time.',
      });
      return;
    }

    // Enforce the minimum 3-photo requirement
    if (photos.length < MIN_PHOTOS) {
      setFeedback({
        type: 'error',
        text: `Please add at least ${MIN_PHOTOS} photos (${photos.length} of ${MIN_PHOTOS} added so far).`,
      });
      return;
    }

    // Parse and validate DD/MM/YYYY + HH:MM
    const parsedDate = parseUkDateTime(dateInput, timeInput);
    if (!parsedDate) {
      setFeedback({
        type: 'error',
        text: 'Please enter a valid date (DD/MM/YYYY) and 24-hour time (HH:MM), e.g. 14/02/2027 and 19:30.',
      });
      return;
    }

    if (validPrice <= 0 || validSeats <= 0) {
      setFeedback({
        type: 'error',
        text: 'Please enter a valid price and seat count.',
      });
      return;
    }

    setLoading(true);
    try {
      // 1. Upload images to Supabase Storage and get their public URLs
      const uploadedImageUrls = await uploadPhotosToStorage(user.id);

      // 2. Save the dinner row in Postgres with the uploaded image URLs
      setUploadStatus('Publishing your feast…');
      const payload = {
        host_id: user.id,
        host_name: displayName ?? 'Table Host',
        host_bio: hostBio.trim() || null,
        title: title.trim(),
        cuisine: cuisine.trim(),
        city: city.trim(),
        neighborhood: neighborhood.trim(),
        description: description.trim() || null,
        price_cents: Math.round(validPrice * 100),
        seats_total: validSeats,
        starts_at: parsedDate.toISOString(),
        drinks,
        includes: includesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        images: uploadedImageUrls,
        courses: courses.filter((c) => c.name.trim()),
        published: true,
      };

      const { data, error } = await supabase
        .from('dinners')
        .insert(payload)
        .select('id')
        .single();

      if (error) throw error;

      setFeedback({
        type: 'success',
        text: 'Your feast is live!',
      });
      navigation.navigate('dinner-detail', { dinnerId: data.id });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not publish feast. Please try again.',
      });
    } finally {
      setLoading(false);
      setUploadStatus(null);
    }
  };

  // Array of 6 fixed slots for rendering the 3x2 dating-app-style grid
  const slotIndices = Array.from({ length: MAX_PHOTOS }, (_, idx) => idx);
  const coverPhotoUri = photos[0]?.uri ?? null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flexOne}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* 1. Brand Masthead Bar */}
          <View style={styles.masthead}>
            <View style={styles.brandRow}>
              <Text style={styles.brandWordmark}>WeFeast!</Text>
              <View style={styles.brandDot} />
              <Text style={styles.brandTagline}>HOST STUDIO</Text>
            </View>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>
                {user ? 'READY TO POST' : 'SIGN IN NEEDED'}
              </Text>
            </View>
          </View>

          {/* 2. Hero Editorial Section */}
          <View style={styles.heroSection}>
            <Text style={styles.heroEyebrow}>03 / HOST A FEAST</Text>
            <Text style={[styles.heading, isTablet && styles.headingWide]}>
              Post an evening at your table.
            </Text>
            <Text style={[styles.caption, isTablet && styles.captionWide]}>
              Share your menu, upload at least {MIN_PHOTOS} photos of your dishes
              or dining table, and welcome guests into your kitchen.
            </Text>
          </View>

          {/* 3. Main Responsive Layout: Form + Live Summary Sidebar */}
          <View style={[styles.layoutGrid, isWide && styles.layoutGridWide]}>
            {/* Left Column: Structured Form Cards */}
            <View style={styles.formColumn}>
              {/* Card A: Photos (Dating-app-style 6-slot grid) */}
              <View style={styles.formCard}>
                <View style={[styles.cardHeader, styles.cardHeaderBetween]}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.cardStep}>01</Text>
                    <Text style={styles.cardTitle}>TABLE & DISH PHOTOS</Text>
                  </View>
                  <Text
                    style={[
                      styles.photoCounter,
                      photos.length >= MIN_PHOTOS && styles.photoCounterReady,
                    ]}
                  >
                    {photos.length}/{MAX_PHOTOS} (MIN {MIN_PHOTOS})
                  </Text>
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.photoHint}>
                    Tap a + tile to add photos from your phone. Your first photo
                    will be used as the cover image.
                  </Text>

                  <View style={styles.photoGrid}>
                    {slotIndices.map((slotIdx) => {
                      const photo = photos[slotIdx];
                      const isRequiredSlot = slotIdx < MIN_PHOTOS;

                      if (photo) {
                        return (
                          <View key={slotIdx} style={styles.photoSlot}>
                            <Image
                              source={{ uri: photo.uri }}
                              style={styles.photoPreview}
                              resizeMode="cover"
                            />
                            {slotIdx === 0 && (
                              <View style={styles.coverBadge}>
                                <Text style={styles.coverBadgeText}>COVER</Text>
                              </View>
                            )}
                            <Pressable
                              onPress={() => removePhoto(slotIdx)}
                              style={styles.removePhotoBtn}
                              accessibilityLabel={`Remove photo ${slotIdx + 1}`}
                            >
                              <Text style={styles.removePhotoText}>×</Text>
                            </Pressable>
                          </View>
                        );
                      }

                      return (
                        <Pressable
                          key={slotIdx}
                          onPress={pickImage}
                          style={[
                            styles.photoSlot,
                            styles.photoSlotEmpty,
                            isRequiredSlot && styles.photoSlotRequired,
                          ]}
                          accessibilityLabel="Add photo"
                        >
                          <View style={styles.plusCircle}>
                            <Text style={styles.plusIcon}>+</Text>
                          </View>
                          <Text style={styles.slotLabel}>
                            {isRequiredSlot ? 'Required' : 'Optional'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Card B: The Essentials */}
              <View style={styles.formCard}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardStep}>02</Text>
                  <Text style={styles.cardTitle}>THE ESSENTIALS</Text>
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.inputLabel}>DINNER TITLE *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Persian Winter Supper, by Fereshteh"
                    placeholderTextColor={Colors.muted}
                    value={title}
                    onChangeText={setTitle}
                  />

                  <Text style={styles.inputLabel}>CUISINE *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Persian, Cantonese, Oaxacan"
                    placeholderTextColor={Colors.muted}
                    value={cuisine}
                    onChangeText={setCuisine}
                  />

                  {/* Split UK Date (DD/MM/YYYY) + Time (HH:MM) */}
                  <View style={[styles.row, !isTablet && styles.columnStack]}>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>DATE (DD/MM/YYYY) *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="14/02/2027"
                        placeholderTextColor={Colors.muted}
                        keyboardType="number-pad"
                        maxLength={10}
                        value={dateInput}
                        onChangeText={(text) => setDateInput(formatDateInput(text))}
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>START TIME (24H) *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="19:30"
                        placeholderTextColor={Colors.muted}
                        keyboardType="number-pad"
                        maxLength={5}
                        value={timeInput}
                        onChangeText={(text) => setTimeInput(formatTimeInput(text))}
                      />
                    </View>
                  </View>

                  {/* One-tap start time pills */}
                  <Text style={styles.quickTimeLabel}>QUICK PICK TIME</Text>
                  <View style={styles.chipRow}>
                    {QUICK_TIMES.map((preset) => {
                      const active = timeInput === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => setTimeInput(preset)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, active && styles.chipTextActive]}
                          >
                            {preset}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={[styles.row, !isTablet && styles.columnStack]}>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>CITY *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="London"
                        placeholderTextColor={Colors.muted}
                        value={city}
                        onChangeText={setCity}
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>NEIGHBOURHOOD *</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Dalston"
                        placeholderTextColor={Colors.muted}
                        value={neighborhood}
                        onChangeText={setNeighborhood}
                      />
                    </View>
                  </View>

                  <View style={[styles.row, !isTablet && styles.columnStack]}>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>PRICE PER SEAT (£) *</Text>
                      <TextInput
                        style={styles.input}
                        keyboardType="numeric"
                        value={priceGbp}
                        onChangeText={setPriceGbp}
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={styles.inputLabel}>SEATS AVAILABLE *</Text>
                      <TextInput
                        style={styles.input}
                        keyboardType="numeric"
                        value={seatsTotal}
                        onChangeText={setSeatsTotal}
                      />
                    </View>
                  </View>
                </View>
              </View>

              {/* Card C: Drinks & Inclusions */}
              <View style={styles.formCard}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardStep}>03</Text>
                  <Text style={styles.cardTitle}>DRINKS & INCLUSIONS</Text>
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.inputLabel}>DRINK POLICY</Text>
                  <View style={styles.chipRow}>
                    {DRINK_OPTIONS.map((opt) => {
                      const active = drinks === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => setDrinks(opt.id)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text
                            style={[styles.chipText, active && styles.chipTextActive]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.inputLabel}>
                    ALSO INCLUDED (COMMA-SEPARATED)
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Welcome drink, sourdough, herbal tea"
                    placeholderTextColor={Colors.muted}
                    value={includesText}
                    onChangeText={setIncludesText}
                  />
                </View>
              </View>

              {/* Card D: Story */}
              <View style={styles.formCard}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardStep}>04</Text>
                  <Text style={styles.cardTitle}>STORY & HOST BIO</Text>
                </View>

                <View style={styles.cardBody}>
                  <Text style={styles.inputLabel}>ABOUT THE EVENING</Text>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    multiline
                    numberOfLines={3}
                    placeholder="Tell guests about your background, the menu story, and what makes it special."
                    placeholderTextColor={Colors.muted}
                    value={description}
                    onChangeText={setDescription}
                  />

                  <Text style={styles.inputLabel}>HOST BIO</Text>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    multiline
                    numberOfLines={2}
                    placeholder="Amateur home chef obsessed with slow-braised stews."
                    placeholderTextColor={Colors.muted}
                    value={hostBio}
                    onChangeText={setHostBio}
                  />
                </View>
              </View>

              {/* Card E: Set Menu Course Builder */}
              <View style={styles.formCard}>
                <View style={[styles.cardHeader, styles.cardHeaderBetween]}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.cardStep}>05</Text>
                    <Text style={styles.cardTitle}>THE SET MENU</Text>
                  </View>
                  <Pressable onPress={addCourse} style={styles.addCourseBtn}>
                    <Text style={styles.addCourseText}>+ Add Course</Text>
                  </Pressable>
                </View>

                <View style={styles.cardBody}>
                  {courses.map((course, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.courseBlock,
                        idx === courses.length - 1 && styles.courseBlockLast,
                      ]}
                    >
                      <View style={styles.courseMetaRow}>
                        <Text style={styles.courseIdxBadge}>
                          {String(idx + 1).padStart(2, '0')} • COURSE
                        </Text>
                        {courses.length > 1 && (
                          <Pressable onPress={() => removeCourse(idx)}>
                            <Text style={styles.removeCourseText}>Remove</Text>
                          </Pressable>
                        )}
                      </View>

                      <TextInput
                        style={styles.input}
                        placeholder="Dish name (e.g. Fesenjan stew)"
                        placeholderTextColor={Colors.muted}
                        value={course.name}
                        onChangeText={(text) => updateCourse(idx, 'name', text)}
                      />
                      <TextInput
                        style={[styles.input, { marginTop: 8 }]}
                        placeholder="Detail (e.g. pomegranate, ground walnut, saffron rice)"
                        placeholderTextColor={Colors.muted}
                        value={course.detail}
                        onChangeText={(text) => updateCourse(idx, 'detail', text)}
                      />
                    </View>
                  ))}
                </View>
              </View>
            </View>

            {/* Right Column: Live Summary & Publish Panel */}
            <View style={[styles.summaryColumn, isWide && styles.summaryColumnWide]}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryEyebrow}>LIVE PREVIEW</Text>

                {coverPhotoUri ? (
                  <Image
                    source={{ uri: coverPhotoUri }}
                    style={styles.previewCoverImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.previewCoverPlaceholder}>
                    <Text style={styles.previewCoverPlaceholderText}>
                      ADD {MIN_PHOTOS}+ PHOTOS
                    </Text>
                  </View>
                )}

                <Text style={styles.summaryTitle}>
                  {title.trim() || 'Your Supper Title'}
                </Text>
                <Text style={styles.summaryMeta}>
                  {cuisine.trim() || 'Cuisine'} •{' '}
                  {neighborhood.trim() || 'Neighbourhood'}
                  {city.trim() ? `, ${city.trim()}` : ''}
                </Text>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Date & time</Text>
                  <Text style={styles.summaryValue}>
                    {dateInput || 'DD/MM/YYYY'} {timeInput ? `at ${timeInput}` : ''}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Photos added</Text>
                  <Text
                    style={[
                      styles.summaryValue,
                      photos.length < MIN_PHOTOS && { color: Colors.primary },
                    ]}
                  >
                    {photos.length} / {MIN_PHOTOS} min
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Price per seat</Text>
                  <Text style={styles.summaryValue}>£{validPrice.toFixed(0)}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Seats available</Text>
                  <Text style={styles.summaryValue}>{validSeats}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Courses listed</Text>
                  <Text style={styles.summaryValue}>{completedCourses}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Drinks</Text>
                  <Text style={styles.summaryValue}>
                    {DRINK_OPTIONS.find((d) => d.id === drinks)?.label}
                  </Text>
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryTotalLabel}>Gross table total</Text>
                  <Text style={styles.summaryTotalValue}>
                    £{grossTotal.toFixed(0)}
                  </Text>
                </View>

                {/* Inline feedback banner (Web + iOS + Android) */}
                {feedback && (
                  <View
                    style={[
                      styles.feedbackBanner,
                      feedback.type === 'success'
                        ? styles.feedbackSuccess
                        : styles.feedbackError,
                    ]}
                  >
                    <Text
                      style={
                        feedback.type === 'success'
                          ? styles.feedbackSuccessText
                          : styles.feedbackErrorText
                      }
                    >
                      {feedback.text}
                    </Text>
                  </View>
                )}

                <Pressable
                  style={[
                    styles.publishButton,
                    loading && styles.publishButtonDisabled,
                  ]}
                  onPress={handlePublish}
                  disabled={loading}
                >
                  {loading ? (
                    <View style={styles.loadingRow}>
                      <ActivityIndicator color="#FFFFFF" size="small" />
                      {uploadStatus && (
                        <Text style={styles.loadingStatusText}>{uploadStatus}</Text>
                      )}
                    </View>
                  ) : (
                    <Text style={styles.publishButtonText}>
                      {!user ? 'Sign In to Publish' : 'Publish Feast'}
                    </Text>
                  )}
                </Pressable>

                {!user && (
                  <Pressable
                    onPress={() => navigation.navigate('auth')}
                    style={styles.signInNote}
                  >
                    <Text style={styles.signInNoteText}>
                      Not signed in yet? Tap here to sign in first →
                    </Text>
                  </Pressable>
                )}
              </View>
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
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'web' ? 24 : 12,
    paddingBottom: 60,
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
    backgroundColor: Colors.primaryLight,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: {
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
    fontSize: 36,
    lineHeight: 42,
  },
  caption: {
    fontSize: 14,
    color: Colors.muted,
    marginTop: 8,
    lineHeight: 22,
  },
  captionWide: {
    fontSize: 15,
    maxWidth: 620,
  },

  // 3. Responsive Grid
  layoutGrid: {
    flexDirection: 'column',
    gap: 16,
  },
  layoutGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 20,
  },
  formColumn: {
    flex: 1,
    gap: 16,
  },
  summaryColumn: {
    width: '100%',
  },
  summaryColumnWide: {
    width: 320,
  },

  // Section Cards
  formCard: {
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

  // Photo Grid (3x2 dating-app style)
  photoCounter: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.primary,
  },
  photoCounterReady: {
    color: Colors.success,
  },
  photoHint: {
    fontSize: 13,
    color: Colors.muted,
    lineHeight: 19,
    marginBottom: 14,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  photoSlot: {
    width: '31%',
    flexGrow: 1,
    aspectRatio: 4 / 3,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: Colors.background,
  },
  photoSlotEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  photoSlotRequired: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  plusCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusIcon: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  slotLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.muted,
    marginTop: 2,
  },
  photoPreview: {
    width: '100%',
    height: '100%',
  },
  coverBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: Colors.foreground,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  coverBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(28, 25, 23, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhotoText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },

  // Inputs
  inputLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
    marginTop: 12,
    marginBottom: 6,
  },
  quickTimeLabel: {
    fontSize: 9,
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
    height: 78,
    paddingTop: 10,
    paddingBottom: 10,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  columnStack: {
    flexDirection: 'column',
    gap: 0,
  },

  // Chips (Quick Times & Drink Policy)
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
    marginBottom: 4,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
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

  // Courses
  addCourseBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: Colors.primaryLight,
  },
  addCourseText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  courseBlock: {
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  courseBlockLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  courseMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  courseIdxBadge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
  removeCourseText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.destructive,
  },

  // Summary / Publish Sidebar
  summaryCard: {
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
  summaryEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: Colors.primary,
  },
  previewCoverImage: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    marginTop: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  previewCoverPlaceholder: {
    width: '100%',
    height: 120,
    borderRadius: 8,
    marginTop: 10,
    backgroundColor: Colors.raise,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCoverPlaceholderText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: Colors.muted,
  },
  summaryTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: Colors.foreground,
    marginTop: 12,
  },
  summaryMeta: {
    fontSize: 13,
    color: Colors.muted,
    marginTop: 4,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 13,
    color: Colors.muted,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.foreground,
  },
  summaryTotalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.foreground,
  },
  summaryTotalValue: {
    fontSize: 18,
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
  publishButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 14,
  },
  publishButtonDisabled: {
    opacity: 0.7,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingStatusText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  publishButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  signInNote: {
    marginTop: 12,
    alignItems: 'center',
  },
  signInNoteText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
});