import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { Colors } from '../constants/theme';

export function AuthScreen() {
  const navigation = useNavigation<any>();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Holds the delayed redirect timer so we can clear it if the screen unmounts
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) {
        clearTimeout(redirectTimer.current);
      }
    };
  }, []);

  // Goes back to the previous screen if one exists, otherwise sends the user to Explore
  const redirectAfterAuth = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('main-tabs', { screen: 'explore' });
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() || email.split('@')[0] },
          },
        });
        if (error) throw error;

        if (data.session) {
          // Session is active immediately (Confirm email is off)
          redirectAfterAuth();
        } else {
          // Account created, but Supabase requires email confirmation before issuing a session
          setSuccessMessage(
            'Account created! Check your email to confirm your address. Taking you back to Explore…'
          );
          redirectTimer.current = setTimeout(() => {
            redirectAfterAuth();
          }, 2500);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        redirectAfterAuth();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardContainer}
      >
        <View style={styles.card}>
          <Text style={styles.badge}>
            {mode === 'signin' ? '02 / SIGN IN' : '02 / JOIN THE TABLE'}
          </Text>
          <Text style={styles.title}>
            {mode === 'signin' ? 'Welcome back.' : 'Pull up a chair.'}
          </Text>

          {errorMessage && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          )}

          {successMessage && (
            <View style={styles.successBanner}>
              <Text style={styles.successBannerText}>{successMessage}</Text>
              <Pressable onPress={redirectAfterAuth} style={styles.continueLink}>
                <Text style={styles.continueLinkText}>Continue to Explore →</Text>
              </Pressable>
            </View>
          )}

          {mode === 'signup' && (
            <View style={styles.fieldBlock}>
              <Text style={styles.label}>YOUR NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="Full Name"
                placeholderTextColor={Colors.muted}
                value={name}
                onChangeText={setName}
              />
            </View>
          )}

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={Colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>PASSWORD</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, { flex: 1, borderWidth: 0 }]}
                placeholder="Minimum 6 characters"
                placeholderTextColor={Colors.muted}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />
              <Pressable
                onPress={() => setShowPassword(!showPassword)}
                style={styles.toggleVisibilityBtn}
              >
                <Text style={styles.toggleVisibilityText}>
                  {showPassword ? 'Hide' : 'View'}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            style={[styles.primaryButton, loading && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {mode === 'signin' ? 'Sign In' : 'Create Account'}
              </Text>
            )}
          </Pressable>

          <Pressable
            style={styles.switchModeButton}
            onPress={() => {
              if (redirectTimer.current) {
                clearTimeout(redirectTimer.current);
              }
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
          >
            <Text style={styles.switchModeText}>
              {mode === 'signin'
                ? 'NO ACCOUNT YET? JOIN →'
                : 'ALREADY HAVE AN ACCOUNT? SIGN IN →'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  keyboardContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: Colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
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
    marginVertical: 6,
  },
  errorBanner: {
    marginTop: 12,
    padding: 10,
    borderRadius: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: {
    color: Colors.destructive,
    fontSize: 13,
    fontWeight: '500',
  },
  successBanner: {
    marginTop: 12,
    padding: 10,
    borderRadius: 6,
    backgroundColor: Colors.successLight,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  successBannerText: {
    color: Colors.success,
    fontSize: 13,
    fontWeight: '500',
  },
  continueLink: {
    marginTop: 8,
  },
  continueLinkText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  fieldBlock: {
    marginTop: 14,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    color: Colors.foreground,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
  },
  toggleVisibilityBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toggleVisibilityText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
  primaryButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 20,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  switchModeButton: {
    alignItems: 'center',
    marginTop: 16,
  },
  switchModeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: Colors.muted,
  },
});