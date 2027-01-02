import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://gdziejdlqiegfhxeqfae.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_TdM2YLPpwBOlkt6MgmGv8A_q_SjYtDX';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // Persists the logged-in session on both mobile (AsyncStorage) and web
    storage: AsyncStorage,
    // Silently refreshes expired auth tokens in the background
    autoRefreshToken: true,
    persistSession: true,
    // True on Web so clicking an email confirmation link logs the user in automatically;
    // False on iOS/Android where there is no browser URL bar
    detectSessionInUrl: Platform.OS === 'web',
  },
});