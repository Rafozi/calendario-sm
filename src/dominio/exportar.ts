import { DIAS_SEMANA_CURTOS, deISO, diaDaSemana } from './datas';
import type { DataISO, Registro, TipoRegistro } from './tipos';

const CABECALHO = ['Data', 'Dia', 'Hora', 'Tipo', 'Título', 'Situação', 'Origem', 'Descrição'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Campo de CSV: entre aspas (com aspas dobradas) quando tem `;`, `"` ou quebra de linha. */
function campo(v: string): string {
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV para o Excel em português: BOM UTF-8, `;` e `\r\n`. Ordena por data e hora (sem hora primeiro). */
export function registrosParaCsv(registros: Registro[], tipos: TipoRegistro[]): string {
  const nomes = new Map(tipos.map((t) => [t.id, t.nome]));
  const ordenados = [...registros].sort((a, b) =>
    a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
  const linhas = ordenados.map((r) => {
    const { ano, mes, dia } = deISO(r.data);
    return [
      `${pad(dia)}/${pad(mes)}/${ano}`,
      DIAS_SEMANA_CURTOS[diaDaSemana(r.data)],
      r.hora ? r.hora.slice(0, 5) : '',
      nomes.get(r.tipo_id) ?? 'tipo removido',
      r.titulo,
      r.status ?? '',
      r.origem,
      r.descricao ?? '',
    ].map(campo).join(';');
  });
  return '\uFEFF' + [CABECALHO.join(';'), ...linhas].join('\r\n');
}

export const nomeArquivo = (prefixo: string, hoje: DataISO, ext: string) => `${prefixo}-${hoje}.${ext}`;
