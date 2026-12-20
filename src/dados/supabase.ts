import { createClient } from '@supabase/supabase-js';
import { fetchComPrazo } from './fetchComPrazo';

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  // sem internet, falha na hora em vez de tentar 3 vezes (1 + 2 + 4 s); com rede ruim, cada tentativa tem prazo
  global: { fetch: fetchComPrazo() },
});
