/**
 * Cliente do Supabase de mentira para os testes de tela com jsdom: sem rede e sem segredo.
 *
 * `from(tabela)` devolve um construtor de consulta que aceita qualquer método encadeado (select, eq, order,
 * range, update…), porque é um Proxy: se o app passar a usar um filtro novo, o teste não quebra. No fim a
 * consulta resolve com as linhas de `banco.tabelas[tabela]`; `.single()` e `.maybeSingle()` devolvem a primeira.
 * Os filtros não são aplicados: aqui interessa só que as telas abram com dados de formato válido.
 */
import { vi } from 'vitest';

type Linha = Record<string, unknown>;

export const TIPO_ESCALA = '00000000-0000-4000-8000-000000000001';
export const TIPO_INSTRUTIVA = '00000000-0000-4000-8000-000000000002';
export const TIPO_LUA = '00000000-0000-4000-8000-000000000003';
export const ID_USUARIO = '00000000-0000-4000-8000-0000000000aa';
export const ID_PREMISSA = '00000000-0000-4000-8000-0000000000b1';
export const ID_REGISTRO = '00000000-0000-4000-8000-0000000000c1';

// os perfis de acesso (migração 30): 1 administra; 2, 3 e 4 só veem, com parâmetros
export const NIVEL_EDICAO = { id: 1, nome: 'Mestre Representante', tipo: 'edicao', horizonte_meses: null, ve_nao_confirmados: true, tipos_ocultos: [] as string[] };
export const NIVEL_PARCIAL = { id: 4, nome: 'Irmandade', tipo: 'visualizacao', horizonte_meses: 1, ve_nao_confirmados: false, tipos_ocultos: [] as string[] };

const hoje = new Date();
const ano = hoje.getFullYear();
const mes = String(hoje.getMonth() + 1).padStart(2, '0');
const agora = hoje.toISOString();

function tabelasIniciais(): Record<string, Linha[]> {
  return {
    niveis: [NIVEL_EDICAO, { ...NIVEL_PARCIAL, id: 2, nome: 'Quadro de Mestre', horizonte_meses: null },
      { ...NIVEL_PARCIAL, id: 3, nome: 'Corpo do Conselho', horizonte_meses: 3 }, NIVEL_PARCIAL],
    tipos_registro: [
      { id: TIPO_ESCALA, codigo: null, nome: 'Sessão de Escala', categoria: 'evento', cor: '#1f5a3d', e_sessao: true },
      { id: TIPO_INSTRUTIVA, codigo: null, nome: 'Sessão Instrutiva', categoria: 'evento', cor: '#7a4b00', e_sessao: true },
      { id: TIPO_LUA, codigo: 'lua', nome: 'Lua', categoria: 'informacao', cor: '#555555', e_sessao: false },
      { id: '00000000-0000-4000-8000-000000000004', codigo: 'feriado', nome: 'Feriado', categoria: 'informacao', cor: '#aa0000', e_sessao: false },
      { id: '00000000-0000-4000-8000-000000000005', codigo: 'comemorativa', nome: 'Data comemorativa', categoria: 'informacao', cor: '#0055aa', e_sessao: false },
      { id: '00000000-0000-4000-8000-000000000006', codigo: 'aniversario', nome: 'Aniversário', categoria: 'informacao', cor: '#aa5500', e_sessao: false },
    ],
    premissas: [
      { id: ID_PREMISSA, modelo: 'recorrencia_mensal', tipo_alvo_id: TIPO_ESCALA,
        parametros: { diaSemana: 6, ocorrencias: [1, 3] }, forca: 'obrigatoria', ativa: true,
        descricao: 'Escala: 1º e 3º sábado de cada mês.', ordem: 10 },
      { id: '00000000-0000-4000-8000-0000000000b2', modelo: 'intervalo', tipo_alvo_id: TIPO_INSTRUTIVA,
        parametros: { minimo: 60, maximo: 80 }, forca: 'preferencia', ativa: false,
        descricao: 'Instrutiva: de 60 a 80 dias entre uma e outra.', ordem: 20 },
      { id: '00000000-0000-4000-8000-0000000000b3', modelo: 'uma_sessao_por_dia', tipo_alvo_id: null,
        parametros: {}, forca: 'obrigatoria', ativa: true, descricao: 'Uma sessão por dia.', ordem: 5 },
    ],
    registros: [
      { id: ID_REGISTRO, tipo_id: TIPO_ESCALA, data: `${ano}-${mes}-10`, hora: '20:00:00', titulo: 'Sessão de Escala',
        descricao: null, status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: agora },
      { id: '00000000-0000-4000-8000-0000000000c2', tipo_id: TIPO_INSTRUTIVA, data: `${ano}-${mes}-17`, hora: null,
        titulo: 'Sessão Instrutiva', descricao: 'a confirmar', status: 'pendente', origem: 'motor',
        chave_geracao: `motor:${TIPO_INSTRUTIVA}:${ano}:1`, atualizado_em: agora },
      { id: '00000000-0000-4000-8000-0000000000c3', tipo_id: TIPO_LUA, data: `${ano}-${mes}-12`, hora: null,
        titulo: 'Lua cheia', descricao: null, status: null, origem: 'calculado',
        chave_geracao: `lua:${ano}:${mes}:cheia`, atualizado_em: agora },
    ],
    aniversarios: [{ id: '00000000-0000-4000-8000-0000000000d1', nome: 'Mestre de Teste', dia: 5, mes: 3 }],
    convites: [{ id: '00000000-0000-4000-8000-0000000000e1', token: 'token-de-teste', nivel_id: null, grau_fixo: null,
      expira_em: new Date(hoje.getTime() + 7 * 864e5).toISOString(), max_usos: 1, usos: 0, revogado: false, criado_em: agora }],
    usuarios: [], // preenchida por entrarComo
    // versao_banco alta: o banco de mentira nunca está "atrás do app" (o teste que quer isso troca a linha)
    app_config: [{ chave: 'versao_minima', valor: '1' }, { chave: 'versao_banco', valor: '9999' },
      { chave: 'ultimo_backup', valor: agora }],
    erros_app: [],
  };
}

/** Estado do cliente falso. Os testes mudam aqui o que o "banco" devolve. */
export const banco = {
  tabelas: tabelasIniciais(),
  /** id do usuário com sessão aberta; null = ninguém entrou */
  sessao: null as string | null,
  /** quantas vezes cada tabela foi consultada (para provar que offline não se vai à rede) */
  consultas: {} as Record<string, number>,
  /** quando preenchido, toda consulta à tabela falha com este erro */
  falhas: {} as Record<string, unknown>,
};

export function reiniciarBanco(): void {
  banco.tabelas = tabelasIniciais();
  banco.sessao = null;
  banco.consultas = {};
  banco.falhas = {};
}

/** Abre sessão como alguém do nível dado. `ativo: false` simula o acesso desativado. */
export function entrarComo(nivel: typeof NIVEL_EDICAO | typeof NIVEL_PARCIAL, extra: Linha = {}): void {
  banco.sessao = ID_USUARIO;
  banco.tabelas.usuarios = [
    // `nivel` embutido: é o que `select('*, nivel:niveis(*)')` devolve
    { id: ID_USUARIO, nome: 'Pessoa de Teste', email: 'pessoa@exemplo.test', nivel_id: nivel.id, ativo: true,
      grau: nivel.id === 1 ? 'mestre_representante' : 'quadro_de_socios', admin: false,
      convite_id: null, criado_em: agora, nivel, ...extra },
    { id: '00000000-0000-4000-8000-0000000000ab', nome: 'Outra Pessoa', email: 'outra@exemplo.test',
      nivel_id: NIVEL_PARCIAL.id, ativo: true, grau: 'corpo_instrutivo', admin: false, convite_id: null, criado_em: agora, nivel: NIVEL_PARCIAL },
  ];
}

const UMA_LINHA = new Set(['single', 'maybeSingle']);

function consulta(tabela: string): unknown {
  banco.consultas[tabela] = (banco.consultas[tabela] ?? 0) + 1;
  let umaLinha = false;
  const resposta = () => {
    const erro = banco.falhas[tabela];
    if (erro) return { data: null, error: erro, count: null };
    const linhas = banco.tabelas[tabela] ?? [];
    return { data: umaLinha ? (linhas[0] ?? null) : linhas, error: null, count: linhas.length };
  };
  const construtor: unknown = new Proxy({}, {
    get(_alvo, nome) {
      if (nome === 'then') {
        return (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, falha);
      }
      if (typeof nome !== 'string') return undefined;
      return () => { if (UMA_LINHA.has(nome)) umaLinha = true; return construtor; };
    },
  });
  return construtor;
}

const semErro = async () => ({ data: null, error: null });

export const supabaseFalso = {
  from: vi.fn((tabela: string) => consulta(tabela)),
  rpc: vi.fn(async (_nome: string, _args?: unknown) =>
    ({ data: [{ valido: true, motivo: 'ok', nivel_nome: null, grau_fixo: null, geral: true }], error: null })),
  auth: {
    getSession: vi.fn(async () =>
      ({ data: { session: banco.sessao ? { user: { id: banco.sessao } } : null }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    signInWithPassword: vi.fn(async (_c: { email: string; password: string }) =>
      ({ data: null, error: { message: 'Invalid login credentials' } as { message: string } | null })),
    signUp: vi.fn(semErro),
    signOut: vi.fn(async () => { banco.sessao = null; return { error: null }; }),
    updateUser: vi.fn(semErro),
    resetPasswordForEmail: vi.fn(semErro),
    registerPasskey: vi.fn(semErro),
    signInWithPasskey: vi.fn(semErro),
    passkey: { list: vi.fn(async () => ({ data: [], error: null })), delete: vi.fn(semErro) },
  },
};
