import { supabase } from './supabase';

/** `app_config.versao_minima`: a menor versão do app que o banco aceita. null se não houver a linha. */
export async function buscarVersaoMinima(): Promise<number | null> {
  const { data, error } = await supabase.from('app_config').select('valor').eq('chave', 'versao_minima').maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const n = Number(data.valor);
  return Number.isFinite(n) ? n : null;
}
