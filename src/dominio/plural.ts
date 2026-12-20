/** "1 registro", "2 registros", "0 registros". O plural padrão é a palavra + "s". */
export function plural(n: number, singular: string, pluralForma = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}
