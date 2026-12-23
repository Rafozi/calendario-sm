/**
 * Importação do calendário regional por planilha (spec §7). Tudo aqui é puro: recebe as células lidas do arquivo e
 * devolve o que a tela mostra na prévia. Ler o arquivo (.xlsx ou .csv) e gravar ficam fora.
 */
import { diasNoMes, paraISO } from './datas';
import type { Alerta, ContextoAno } from './motor/tipos';
import { compararAlertas, validar } from './motor/validar';
import type { DataISO, Registro } from './tipos';

/** Uma célula como chega do arquivo: texto no CSV; no .xlsx também número, data ou verdadeiro/falso. */
export type Celula = string | number | boolean | Date | null | undefined;

/**
 * Os três jeitos de uma linha: evento regional e sessão regional (geram alerta se caem em dia de sessão do núcleo) ou
 * informação regional (só aparece no dia). Evento e sessão só mudam o tipo gravado, e com ele o tom da cor.
 */
export type Jeito = 'evento' | 'sessao' | 'informacao';
export const JEITOS: readonly Jeito[] = ['evento', 'sessao', 'informacao'];
export const NOMES_JEITO: Record<Jeito, string> = { evento: 'Evento', sessao: 'Sessão', informacao: 'Informação' };
const ehJeito = (v: unknown): v is Jeito => typeof v === 'string' && (JEITOS as readonly string[]).includes(v);

export const CAMPOS = ['data', 'titulo', 'hora', 'descricao', 'jeito'] as const;
export type CampoImportacao = (typeof CAMPOS)[number];
export const CAMPOS_OBRIGATORIOS: readonly CampoImportacao[] = ['data', 'titulo'];
export const NOMES_CAMPO: Record<CampoImportacao, string> = {
  data: 'Data', titulo: 'Título', hora: 'Hora', descricao: 'Descrição', jeito: 'Jeito (evento, sessão ou informação)',
};

/** Coluna (posição no arquivo, a partir de 0) de cada campo; null = o arquivo não tem. */
export type MapaColunas = Record<CampoImportacao, number | null>;

/** O que fica guardado no lote, para sugerir na próxima planilha: o NOME da coluna de cada campo. */
export interface MapeamentoSalvo {
  colunas: Partial<Record<CampoImportacao, string>>;
  jeitoPadrao: Jeito;
}

export interface LinhaPlanilha {
  /** Número da linha no arquivo (a do cabeçalho é a 1 quando o arquivo começa por ele). */
  n: number;
  celulas: Celula[];
}
export interface Planilha { cabecalho: string[]; linhas: LinhaPlanilha[] }

/** Acima disto o banco recusa: uma planilha regional de um ano tem dezenas de linhas, não milhares. */
export const MAX_LINHAS = 2000;

// ---------- texto ----------

/** Minúsculas, sem acento e sem espaços: "N. Samaúma" e "n.samauma" são o mesmo título. Igual a `titulo_normalizado` do banco. */
export function tituloNormalizado(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s\u00a0]+/g, '');
}

/** Duas linhas são o mesmo registro quando têm a mesma data e o mesmo título normalizado. */
export const chaveDuplicado = (data: DataISO, titulo: string): string => `${data}|${tituloNormalizado(titulo)}`;

const textoDe = (c: Celula): string => (c === null || c === undefined ? '' : c instanceof Date ? c.toISOString() : String(c)).trim();
const vazia = (c: Celula): boolean => textoDe(c) === '';

/**
 * Bytes do arquivo de texto → texto. UTF-8 (com ou sem BOM); se não for UTF-8 válido, é o "CSV" que o Excel do
 * Windows grava (Windows-1252), e os acentos são lidos assim.
 */
export function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ---------- CSV ----------

/** Separador do arquivo: o que mais aparece na primeira linha, fora das aspas (`;` no Excel em português, ou `,`). */
function separadorDe(texto: string): string {
  let aspas = false; let pontoVirgula = 0; let virgula = 0; let tab = 0;
  for (const ch of texto) {
    if (ch === '"') aspas = !aspas;
    else if (!aspas) {
      if (ch === '\n' || ch === '\r') break;
      if (ch === ';') pontoVirgula++; else if (ch === ',') virgula++; else if (ch === '\t') tab++;
    }
  }
  if (tab > pontoVirgula && tab > virgula) return '\t';
  return virgula > pontoVirgula ? ',' : ';';
}

/**
 * Lê um CSV: separador `;` ou `,` (descoberto pela primeira linha), campos entre aspas (com `""` para uma aspa, e
 * com quebra de linha ou separador dentro), BOM no começo, fim de linha `\n` ou `\r\n`. Devolve todas as linhas,
 * inclusive as vazias (como `['']`), para o número da linha bater com o do arquivo.
 */
export function lerCsv(textoBruto: string): string[][] {
  const texto = textoBruto.replace(/^\uFEFF/, '');
  if (texto === '') return [];
  const sep = separadorDe(texto);
  const linhas: string[][] = [];
  let linha: string[] = []; let campo = ''; let aspas = false; let i = 0;
  const fecharCampo = () => { linha.push(campo); campo = ''; };
  const fecharLinha = () => { fecharCampo(); linhas.push(linha); linha = []; };
  while (i < texto.length) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
        aspas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === '') aspas = true;
    else if (ch === sep) fecharCampo();
    else if (ch === '\n') fecharLinha();
    else if (ch === '\r') { if (texto[i + 1] !== '\n') fecharLinha(); } // \r\n: o \n fecha
    else campo += ch;
    i++;
  }
  if (campo !== '' || linha.length > 0) fecharLinha();
  return linhas;
}

/**
 * Separa o cabeçalho (a primeira linha que tem alguma coisa) das linhas de dados. Linhas todas vazias saem; cada
 * linha guarda o número que tem no arquivo, para a prévia dizer "linha 7".
 */
export function montarPlanilha(matriz: Celula[][]): Planilha {
  const iCab = matriz.findIndex((l) => l.some((c) => !vazia(c)));
  if (iCab < 0) return { cabecalho: [], linhas: [] };
  const cabecalho = matriz[iCab].map(textoDe);
  while (cabecalho.length > 0 && cabecalho[cabecalho.length - 1] === '') cabecalho.pop();
  const linhas: LinhaPlanilha[] = [];
  matriz.forEach((celulas, i) => { if (i > iCab && celulas.some((c) => !vazia(c))) linhas.push({ n: i + 1, celulas }); });
  return { cabecalho, linhas };
}

/** Nome de uma coluna para mostrar: o do cabeçalho, ou "Coluna C" quando o cabeçalho está vazio. */
export const nomeDaColuna = (cabecalho: string[], i: number): string =>
  cabecalho[i]?.trim() || `Coluna ${String.fromCharCode(65 + (i % 26))}`;

// ---------- mapeamento ----------

const SINONIMOS: Record<CampoImportacao, string[]> = {
  data: ['data', 'dia', 'quando', 'date', 'datadoevento'],
  titulo: ['titulo', 'evento', 'nome', 'atividade', 'assunto', 'programacao', 'title', 'nomedoevento'],
  hora: ['hora', 'horario', 'inicio', 'horas', 'time'],
  descricao: ['descricao', 'detalhes', 'detalhe', 'observacao', 'observacoes', 'obs', 'local', 'nota', 'notas'],
  jeito: ['jeito', 'tipo', 'alerta', 'geraalerta', 'categoria'],
};

export const MAPA_VAZIO: MapaColunas = { data: null, titulo: null, hora: null, descricao: null, jeito: null };

/**
 * Sugere a coluna de cada campo: primeiro pelo último mapeamento gravado (mesmo nome de coluna), depois pelos nomes
 * mais comuns do cabeçalho. Cada coluna serve a um campo só.
 */
export function sugerirMapeamento(cabecalho: string[], salvo?: MapeamentoSalvo | null): MapaColunas {
  const nomes = cabecalho.map(tituloNormalizado);
  const mapa: MapaColunas = { ...MAPA_VAZIO };
  const usadas = new Set<number>();
  const tomar = (campo: CampoImportacao, i: number) => { if (i >= 0 && !usadas.has(i) && mapa[campo] === null) { mapa[campo] = i; usadas.add(i); } };
  for (const campo of CAMPOS) {
    const nome = salvo?.colunas?.[campo];
    if (typeof nome === 'string' && nome.trim()) tomar(campo, nomes.indexOf(tituloNormalizado(nome)));
  }
  for (const campo of CAMPOS) {
    for (const s of SINONIMOS[campo]) tomar(campo, nomes.findIndex((n, i) => n === s && !usadas.has(i)));
  }
  // por último, nome que começa com o sinônimo ("Data do evento", "Título / tema")
  for (const campo of CAMPOS) {
    for (const s of SINONIMOS[campo]) tomar(campo, nomes.findIndex((n, i) => n.startsWith(s) && !usadas.has(i)));
  }
  return mapa;
}

/** O mapeamento como é gravado no lote: pelo nome das colunas. */
export function mapeamentoParaSalvar(cabecalho: string[], mapa: MapaColunas, jeitoPadrao: Jeito): MapeamentoSalvo {
  const colunas: MapeamentoSalvo['colunas'] = {};
  for (const campo of CAMPOS) {
    const i = mapa[campo];
    if (i !== null && cabecalho[i]?.trim()) colunas[campo] = cabecalho[i].trim();
  }
  return { colunas, jeitoPadrao };
}

/** Lê um mapeamento gravado (jsonb do banco): qualquer coisa fora do formato é ignorada. */
export function lerMapeamentoSalvo(v: unknown): MapeamentoSalvo | null {
  if (!v || typeof v !== 'object') return null;
  const bruto = v as { colunas?: unknown; jeitoPadrao?: unknown };
  if (!bruto.colunas || typeof bruto.colunas !== 'object') return null;
  const colunas: MapeamentoSalvo['colunas'] = {};
  for (const campo of CAMPOS) {
    const nome = (bruto.colunas as Record<string, unknown>)[campo];
    if (typeof nome === 'string' && nome.trim()) colunas[campo] = nome;
  }
  return { colunas, jeitoPadrao: ehJeito(bruto.jeitoPadrao) ? bruto.jeitoPadrao : 'evento' };
}

// ---------- células ----------

export type Lido<T> = { ok: true; valor: T } | { ok: false; motivo: string };
const ok = <T>(valor: T): Lido<T> => ({ ok: true, valor });
const falha = (motivo: string): Lido<never> => ({ ok: false, motivo });

const dataDe = (ano: number, mes: number, dia: number, original: string): Lido<DataISO> => {
  if (ano < 1900 || ano > 2200) return falha(`ano fora do esperado: "${original}"`);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) return falha(`data que não existe: "${original}"`);
  return ok(paraISO(ano, mes, dia));
};

/** Número de série de data do Excel (dias desde 30/12/1899) → data. */
function dataDoNumeroExcel(n: number): Date {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000);
}

/**
 * Data de uma célula. Aceita: célula de data do Excel; `dd/mm/aaaa` (também com `-` ou `.`, e ano com 2 dígitos);
 * `dd/mm`, que usa `anoPadrao`; e `aaaa-mm-dd`.
 */
export function interpretarData(celula: Celula, anoPadrao: number | null): Lido<DataISO> {
  if (celula instanceof Date) {
    if (Number.isNaN(celula.getTime())) return falha('data não reconhecida');
    // o leitor de .xlsx devolve a data como meia-noite UTC
    return dataDe(celula.getUTCFullYear(), celula.getUTCMonth() + 1, celula.getUTCDate(), celula.toISOString().slice(0, 10));
  }
  if (typeof celula === 'number') {
    // célula de data sem formato de data: o número de série do Excel (1955 a 2119)
    if (!Number.isFinite(celula) || celula < 20000 || celula > 80000) return falha(`data não reconhecida: "${celula}"`);
    const d = dataDoNumeroExcel(celula);
    return dataDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), String(celula));
  }
  const t = textoDe(celula);
  if (t === '') return falha('sem data');
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(t);
  if (iso) return dataDe(Number(iso[1]), Number(iso[2]), Number(iso[3]), t);
  const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/.exec(t);
  if (!br) return falha(`data não reconhecida: "${t}"`);
  if (br[3] === undefined) {
    if (anoPadrao === null) return falha(`data sem ano: "${t}" (escolha o ano acima)`);
    return dataDe(anoPadrao, Number(br[2]), Number(br[1]), t);
  }
  const ano = br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3]);
  return dataDe(ano, Number(br[2]), Number(br[1]), t);
}

/** A célula é uma data escrita sem ano (`dd/mm`)? Com alguma assim, a tela pede o ano. */
export function dataSemAno(celula: Celula): boolean {
  return typeof celula === 'string' && /^\d{1,2}[/.-]\d{1,2}$/.test(celula.trim());
}

const pad = (n: number) => String(n).padStart(2, '0');
const horaDe = (h: number, m: number, original: string): Lido<string | null> =>
  (h >= 0 && h <= 23 && m >= 0 && m <= 59 ? ok(`${pad(h)}:${pad(m)}`) : falha(`hora que não existe: "${original}"`));

/** Hora de uma célula (opcional): vazia = sem hora. Aceita `19:30`, `19:30:00`, `19h30`, `19h`, `19` e a célula de hora do Excel. */
export function interpretarHora(celula: Celula): Lido<string | null> {
  if (celula instanceof Date) {
    return Number.isNaN(celula.getTime()) ? falha('hora não reconhecida') : horaDe(celula.getUTCHours(), celula.getUTCMinutes(), '');
  }
  if (typeof celula === 'number') {
    // célula de hora do Excel: fração do dia (0,8125 = 19:30)
    if (celula >= 0 && celula < 1) { const min = Math.round(celula * 1440); return horaDe(Math.floor(min / 60) % 24, min % 60, String(celula)); }
    return Number.isInteger(celula) ? horaDe(celula, 0, String(celula)) : falha(`hora não reconhecida: "${celula}"`);
  }
  const t = textoDe(celula).toLowerCase();
  if (t === '' || t === '-' || t === '—') return ok(null);
  const m = /^(\d{1,2})(?:\s*(?::|h|hs|hrs)\s*(\d{2})?(?::\d{2})?)?\s*(?:h|hs|hrs|min)?$/.exec(t);
  if (!m) return falha(`hora não reconhecida: "${textoDe(celula)}"`);
  return horaDe(Number(m[1]), Number(m[2] ?? 0), textoDe(celula));
}

const VALORES_EVENTO = new Set(['evento', 'eventos', 'e', 'ev', 'sim', 's', 'x', 'alerta', 'comalerta', 'true', 'verdadeiro', '1',
  'encontro', 'reuniao']);
const VALORES_SESSAO = new Set(['sessao', 'sessoes']);
const VALORES_INFORMACAO = new Set(['informacao', 'informacoes', 'info', 'i', 'inf', 'nao', 'n', 'semalerta', 'false', 'falso', '0',
  'aviso', 'aniversario', 'lembrete']);

/**
 * Jeito de uma célula. Vazia: o padrão do arquivo. Aceita evento/sessão/informação (e info), e sim/não de uma coluna
 * "alerta". Valor que não se reconhece não derruba a linha: fica o padrão, com `reconhecido: false` para a tela avisar.
 */
export function interpretarJeito(celula: Celula, padrao: Jeito): { jeito: Jeito; reconhecido: boolean } {
  if (typeof celula === 'boolean') return { jeito: celula ? 'evento' : 'informacao', reconhecido: true };
  const t = tituloNormalizado(textoDe(celula)).replace(/[^a-z0-9]/g, '');
  if (t === '') return { jeito: padrao, reconhecido: true };
  if (VALORES_SESSAO.has(t)) return { jeito: 'sessao', reconhecido: true };
  if (VALORES_EVENTO.has(t)) return { jeito: 'evento', reconhecido: true };
  if (VALORES_INFORMACAO.has(t)) return { jeito: 'informacao', reconhecido: true };
  return { jeito: padrao, reconhecido: false };
}

// ---------- prévia ----------

/** nova: será gravada; invalida: tem um problema; ja_existe: já está no calendário; repetida: aparece antes no mesmo arquivo. */
export type Situacao = 'nova' | 'invalida' | 'ja_existe' | 'repetida';

export interface LinhaPrevia {
  n: number;
  situacao: Situacao;
  /** Por que não entra (linha inválida), em português. */
  motivo: string | null;
  /** Aviso que não impede gravar (ex.: jeito não reconhecido, ficou o padrão). */
  nota: string | null;
  data: DataISO | null;
  hora: string | null;
  titulo: string;
  descricao: string | null;
  jeito: Jeito;
}

export interface OpcoesPrevia {
  /** Ano das datas escritas como `dd/mm`. */
  anoPadrao: number | null;
  /** Jeito das linhas sem coluna de jeito, ou com a célula vazia. */
  jeitoPadrao: Jeito;
  /** Jeito trocado à mão na prévia, por número de linha. */
  jeitos?: Readonly<Record<number, Jeito>>;
}

export const MAX_TITULO = 200;

/**
 * A prévia da planilha: cada linha com o que foi lido e a situação. `existentes` são os registros regionais que já
 * estão no banco (data e título): a linha igual a um deles é "já existe" e será pulada, o que permite importar de novo
 * uma versão atualizada da planilha sem duplicar.
 */
export function montarPrevia(
  planilha: Planilha, mapa: MapaColunas, opcoes: OpcoesPrevia, existentes: readonly Pick<Registro, 'data' | 'titulo'>[],
): LinhaPrevia[] {
  const noBanco = new Set(existentes.map((r) => chaveDuplicado(r.data, r.titulo)));
  const noArquivo = new Set<string>();
  const cel = (l: LinhaPlanilha, campo: CampoImportacao): Celula => (mapa[campo] === null ? null : l.celulas[mapa[campo]!]);
  return planilha.linhas.map((l) => {
    const titulo = textoDe(cel(l, 'titulo')).replace(/\s+/g, ' ');
    const descricao = textoDe(cel(l, 'descricao')) || null;
    const lidoJeito = interpretarJeito(cel(l, 'jeito'), opcoes.jeitoPadrao);
    const jeito = opcoes.jeitos?.[l.n] ?? lidoJeito.jeito;
    const data = interpretarData(cel(l, 'data'), opcoes.anoPadrao);
    const hora = interpretarHora(cel(l, 'hora'));
    const base = { n: l.n, titulo, descricao, jeito, data: data.ok ? data.valor : null, hora: hora.ok ? hora.valor : null, nota: null };
    const invalida = (motivo: string): LinhaPrevia => ({ ...base, situacao: 'invalida', motivo });
    if (!data.ok) return invalida(data.motivo);
    if (titulo === '') return invalida('sem título');
    if (titulo.length > MAX_TITULO) return invalida(`título com mais de ${MAX_TITULO} letras`);
    if (!hora.ok) return invalida(hora.motivo);
    const chave = chaveDuplicado(data.valor, titulo);
    if (noBanco.has(chave)) return { ...base, situacao: 'ja_existe', motivo: null };
    if (noArquivo.has(chave)) return { ...base, situacao: 'repetida', motivo: null };
    noArquivo.add(chave);
    const nota = lidoJeito.reconhecido || opcoes.jeitos?.[l.n] ? null
      : `jeito "${textoDe(cel(l, 'jeito'))}" não reconhecido: ficou ${NOMES_JEITO[jeito].toLowerCase()}`;
    return { ...base, situacao: 'nova', motivo: null, nota };
  });
}

/** Linha no formato que a função do banco `importar_regional` recebe. */
export interface LinhaParaGravar { data: DataISO; hora: string | null; titulo: string; descricao: string | null; jeito: Jeito }

/** As linhas que vão ser gravadas: as novas que continuam marcadas. */
export function linhasParaGravar(previa: readonly LinhaPrevia[], desmarcadas: ReadonlySet<number>): LinhaParaGravar[] {
  return previa.filter((l) => l.situacao === 'nova' && !desmarcadas.has(l.n))
    .map((l) => ({ data: l.data!, hora: l.hora, titulo: l.titulo, descricao: l.descricao, jeito: l.jeito }));
}

export interface ResumoPrevia { total: number; novas: number; marcadas: number; invalidas: number; jaExistem: number; repetidas: number }
export function resumirPrevia(previa: readonly LinhaPrevia[], desmarcadas: ReadonlySet<number>): ResumoPrevia {
  const conta = (s: Situacao) => previa.filter((l) => l.situacao === s).length;
  return {
    total: previa.length, novas: conta('nova'), invalidas: conta('invalida'), jaExistem: conta('ja_existe'), repetidas: conta('repetida'),
    marcadas: previa.filter((l) => l.situacao === 'nova' && !desmarcadas.has(l.n)).length,
  };
}

// ---------- alertas ----------

export const ID_SIMULADO = 'regional-novo:';

export interface AlertaDaImportacao {
  chave: string;
  forca: Alerta['forca'];
  mensagem: string;
  /** A sessão do núcleo que já está lançada no dia. */
  sessao: Pick<Registro, 'id' | 'data' | 'titulo'>;
}

/**
 * Os alertas que os eventos novos causariam nas sessões do núcleo já lançadas: roda as premissas do ano com e sem os
 * eventos e devolve só os alertas novos. Com a premissa "evento regional no mesmo dia" desligada, não devolve nada.
 * `tipoEventoId` é o tipo "Regional"; evento e sessão regional contam igual. Informação regional nunca entra (não gera alerta).
 */
export function alertasDaImportacao(
  base: Omit<ContextoAno, 'ano'>, linhas: readonly LinhaParaGravar[], tipoEventoId: string | null,
): AlertaDaImportacao[] {
  const eventos = linhas.filter((l) => l.jeito !== 'informacao');
  if (eventos.length === 0 || !tipoEventoId) return [];
  const simulados: Registro[] = eventos.map((l, i) => ({
    id: `${ID_SIMULADO}${i}`, tipo_id: tipoEventoId, data: l.data, hora: l.hora, titulo: l.titulo, descricao: null,
    status: 'confirmado', origem: 'regional', chave_geracao: null, atualizado_em: '',
  }));
  const porId = new Map(base.registros.map((r) => [r.id, r]));
  const anos = [...new Set(eventos.map((l) => Number(l.data.slice(0, 4))))].sort();
  const out: AlertaDaImportacao[] = [];
  for (const ano of anos) {
    const { novos } = compararAlertas(validar({ ...base, ano }), validar({ ...base, ano, registros: [...base.registros, ...simulados] }), '');
    for (const a of novos) {
      const sessao = a.registrosIds.map((id) => porId.get(id)).find((r) => r !== undefined);
      if (sessao) out.push({ chave: a.chave, forca: a.forca, mensagem: a.mensagem, sessao: { id: sessao.id, data: sessao.data, titulo: sessao.titulo } });
    }
  }
  return out.sort((a, b) => a.sessao.data.localeCompare(b.sessao.data));
}

// ---------- modelo ----------

/** Planilha de exemplo para baixar: o cabeçalho que a tela reconhece sozinha e três linhas fictícias, uma de cada jeito. */
export function modeloCsv(ano: number): string {
  return '\uFEFF' + [
    'data;titulo;jeito;hora;descricao',
    `15/03/${ano};Encontro regional de exemplo;evento;09:00;Linha de exemplo: apague antes de usar`,
    `10/04/${ano};Sessão regional de exemplo;sessão;20:00;Linha de exemplo: apague antes de usar`,
    `20/04/${ano};Aniversário do Núcleo Exemplo;informação;;Linha de exemplo: apague antes de usar`,
  ].join('\r\n') + '\r\n';
}
