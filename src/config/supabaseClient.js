import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const pickKey = (...candidates) => {
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
};

const supabaseUrl = pickKey(
  process.env.SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_URL
);

const supabaseKey = pickKey(
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  process.env.SUPABASE_PUBLISHABLE_KEY,
  process.env.SUPABASE_ANON_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
);

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Error: Supabase credentials are missing from environment variables.');
  process.exit(1);
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});
