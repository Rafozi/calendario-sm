/** Limite padrão de linhas por resposta da API do Supabase (`max_rows`). */
export const PAGINA = 1000;

/**
 * Lê todas as páginas de uma consulta: a API corta em `PAGINA` linhas sem avisar.
 * A consulta precisa de uma ordem estável (ex.: `.order('data').order('id')`) para as páginas não se sobreporem.
 */
export async function todasAsPaginas<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw error;
    tudo.push(...(data ?? []));
    if (!data || data.length < PAGINA) return tudo;
  }
}
