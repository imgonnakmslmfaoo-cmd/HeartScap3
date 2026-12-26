import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://ieapojymuhvfoicxbnsv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_qGY0chmbmkWVJVpU1Hhmjg_qogq3Gnz';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
