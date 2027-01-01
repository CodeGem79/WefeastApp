import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  Alert,
  ActivityIndicator,
  SafeAreaView,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { Colors } from '../constants/themes';
import type { Course } from '../lib/dinners';

export function HostDinnerScreen() {
  const navigation = useNavigation<any>();
  const { user, displayName } = useAuth();

  const [title, setTitle] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [description, setDescription] = useState('');
  const [priceGbp, setPriceGbp] = useState('35');
  const [seatsTotal, setSeatsTotal] = useState('8');
  const [startsAt, setStartsAt] = useState('');
  const [drinks, setDrinks] = useState('byob');
  const [includesText, setIncludesText] = useState('');
  const [imagesText, setImagesText] = useState('');
  const [hostBio, setHostBio] = useState('');
  const [courses, setCourses] = useState<Course[]>([
    { name: '', detail: '' },
    { name: '', detail: '' },
  ]);
  const [loading, setLoading] = useState(false);

  const addCourse = () => {
    setCourses([...courses, { name: '', detail: '' }]);
  };

  const updateCourse = (index: number, field: 'name' | 'detail', value: string) => {
    const updated = [...courses];
    updated[index] = { ...updated[index], [field]: value };
    setCourses(updated);
  };

  const handlePublish = async () => {
    if (!user) {
      Alert.alert('Authentication required', 'Please sign in to publish a feast.');
      return;
    }
    if (!title || !cuisine || !city || !neighborhood || !startsAt) {
      Alert.alert('Missing details', 'Please complete the required feast fields.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        host_id: user.id,
        host_name: displayName ?? 'Table Host',
        host_bio: hostBio || null,
        title,
        cuisine,
        city,
        neighborhood,
        description: description || null,
        price_cents: Math.round(Number(priceGbp) * 100),
        seats_total: Number(seatsTotal),
        starts_at: new Date(startsAt).toISOString(),
        drinks,
        includes: includesText.split(',').map((s) => s.trim()).filter(Boolean),
        images: imagesText.split('\n').map((s) => s.trim()).filter(Boolean),
        courses: courses.filter((c) => c.name.trim()),
        published: true,
      };

      const { data, error } = await supabase.from('dinners').insert(payload).select('id').single();
      if (error) throw error;

      Alert.alert('Feast is Live!', 'Your table has been published.', [
        { text: 'View Dinner', onPress: () => navigation.navigate('dinner-detail', { dinnerId: data.id }) },
      ]);
    } catch (err: any) {
      Alert.alert('Publish Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.badge}>03 / HOST A FEAST</Text>
        <Text style={styles.heading}>Post an evening at your table.</Text>

        <View style={styles.formCard}>
          <Text style={styles.inputLabel}>Dinner Title</Text>
          <TextInput
            style={styles.input}
            placeholder="Persian Winter Supper, by Fereshteh"
            placeholderTextColor={Colors.muted}
            value={title}
            onChangeText={setTitle}
          />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Cuisine</Text>
              <TextInput
                style={styles.input}
                placeholder="Mexican, Cantonese..."
                placeholderTextColor={Colors.muted}
                value={cuisine}
                onChangeText={setCuisine}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Price Per Seat (£)</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={priceGbp}
                onChangeText={setPriceGbp}
              />
            </View>
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>City</Text>
              <TextInput style={styles.input} placeholder="London" placeholderTextColor={Colors.muted} value={city} onChangeText={setCity} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Neighborhood</Text>
              <TextInput style={styles.input} placeholder="Dalston" placeholderTextColor={Colors.muted} value={neighborhood} onChangeText={setNeighborhood} />
            </View>
          </View>

          <Text style={styles.inputLabel}>Date & Time (YYYY-MM-DDTHH:MM)</Text>
          <TextInput
            style={styles.input}
            placeholder="2026-12-18T19:30"
            placeholderTextColor={Colors.muted}
            value={startsAt}
            onChangeText={setStartsAt}
          />

          <Text style={styles.inputLabel}>Seats Available</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={seatsTotal}
            onChangeText={setSeatsTotal}
          />

          <Text style={styles.inputLabel}>About the Evening</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            multiline
            numberOfLines={3}
            placeholder="Tell guests about your background, the menu story, and what makes it special."
            placeholderTextColor={Colors.muted}
            value={description}
            onChangeText={setDescription}
          />

          <Text style={styles.inputLabel}>Host Bio</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            multiline
            numberOfLines={2}
            placeholder="Amateur home chef obsessed with slow-braised stews."
            placeholderTextColor={Colors.muted}
            value={hostBio}
            onChangeText={setHostBio}
          />

          <Text style={styles.inputLabel}>Dish Photo URLs (one per line)</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            multiline
            numberOfLines={2}
            placeholder="https://images.unsplash.com/..."
            placeholderTextColor={Colors.muted}
            value={imagesText}
            onChangeText={setImagesText}
          />
        </View>

        {/* Course-By-Course Builder */}
        <View style={styles.formCard}>
          <View style={styles.courseHeader}>
            <Text style={styles.inputLabel}>THE SET MENU, COURSE BY COURSE</Text>
            <Pressable onPress={addCourse}>
              <Text style={styles.addCourseText}>+ Add Course</Text>
            </Pressable>
          </View>

          {courses.map((course, idx) => (
            <View key={idx} style={styles.courseInputBlock}>
              <Text style={styles.courseIdxText}>Course {idx + 1}</Text>
              <TextInput
                style={styles.input}
                placeholder="Dish name (e.g. Fesenjan stew)"
                placeholderTextColor={Colors.muted}
                value={course.name}
                onChangeText={(text) => updateCourse(idx, 'name', text)}
              />
              <TextInput
                style={[styles.input, { marginTop: 4 }]}
                placeholder="Detail (e.g. pomegranate, ground walnut, saffron rice)"
                placeholderTextColor={Colors.muted}
                value={course.detail}
                onChangeText={(text) => updateCourse(idx, 'detail', text)}
              />
            </View>
          ))}
        </View>

        <Pressable
          style={[styles.publishButton, loading && { opacity: 0.6 }]}
          onPress={handlePublish}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.publishButtonText}>Publish Feast</Text>}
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
  container: {
    padding: 16,
    paddingBottom: 60,
  },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  heading: {
    fontSize: 26,
    fontWeight: '700',
    color: Colors.foreground,
    marginVertical: 8,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginTop: 12,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.muted,
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    color: Colors.foreground,
  },
  multilineInput: {
    height: 70,
    paddingTop: 8,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  courseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  addCourseText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  courseInputBlock: {
    marginVertical: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.raise,
  },
  courseIdxText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.muted,
    marginBottom: 2,
  },
  publishButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 20,
  },
  publishButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});