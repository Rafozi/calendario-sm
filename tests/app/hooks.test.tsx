/**
 * Os ganchos de carga e de ação, com e sem internet. Sem internet eles não podem ir à rede: com o token vencido,
 * a renovação do login esperaria ~25 s antes de falhar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ID_PREMISSA, banco, reiniciarBanco } from './apoio/supabaseFalso';
import { assentar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador } from './apoio/tela';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/supabaseFalso')).supabaseFalso }));

const { useAcao, useCarregar } = await import('../../src/app/useCarregar');
const { SEM_CONEXAO, useContextoAnos } = await import('../../src/app/useContextoAnos');
const { esquecerTipos } = await import('../../src/app/cacheTipos');
const { lerCache, limparCacheDeDados } = await import('../../src/dados/cacheOffline');

/** Monta um componente que só chama o gancho e guarda o último valor devolvido. */
async function usar<T>(gancho: () => T): Promise<{ atual: T }> {
  const ref = {} as { atual: T };
  function Sonda() { ref.atual = gancho(); return null; }
  await montar(<Sonda />);
  return ref;
}

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  localStorage.clear();
  esquecerTipos();
});
afterEach(desmontarTudo);

describe('useCarregar', () => {
  it('busca ao abrir e entrega os dados', async () => {
    const buscar = vi.fn(async () => ['a', 'b']);
    const r = await usar(() => useCarregar(buscar));
    await esperar(() => !r.atual.carregando, 'a carga terminar');
    expect(r.atual.dados).toEqual(['a', 'b']);
    expect(r.atual.erro).toBe(false);
  });

  it('falha da busca vira erro, e "tentar de novo" busca outra vez', async () => {
    const buscar = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue('ok');
    const r = await usar(() => useCarregar(buscar));
    await esperar(() => !r.atual.carregando, 'a carga terminar');
    expect(r.atual.erro).toBe(true);
    expect(r.atual.dados).toBeNull();
    r.atual.tentarDeNovo();
    await esperar(() => r.atual.dados === 'ok', 'a segunda tentativa');
    expect(r.atual.erro).toBe(false);
  });

  it('sem internet, falha na hora e não chama a busca', async () => {
    definirOnline(false);
    const buscar = vi.fn(async () => 'nunca');
    const r = await usar(() => useCarregar(buscar));
    await esperar(() => !r.atual.carregando, 'a carga terminar');
    expect(r.atual.erro).toBe(true);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('a resposta de uma tela que já saiu é ignorada', async () => {
    let soltar!: (v: string) => void;
    const buscar = vi.fn(() => new Promise<string>((ok) => { soltar = ok; }));
    await usar(() => useCarregar(buscar));
    await desmontarTudo();
    soltar('tarde demais'); // não pode dar erro nem aviso de atualização em componente desmontado
    await assentar(5);
  });
});

describe('useAcao', () => {
  it('ação que dá certo devolve true e não deixa erro', async () => {
    const r = await usar(() => useAcao());
    const acao = vi.fn(async () => {});
    let ok: boolean | undefined;
    const p = r.atual.executar(acao, '', 'Não deu.').then((v) => { ok = v; });
    await assentar(5); await p;
    expect(ok).toBe(true);
    expect(acao).toHaveBeenCalledTimes(1);
    expect(r.atual.erro).toBe('');
    expect(r.atual.ocupado).toBe(false);
  });

  it('ação que falha devolve false e guarda a mensagem de falha', async () => {
    const r = await usar(() => useAcao());
    let ok: boolean | undefined;
    const p = r.atual.executar(async () => { throw new Error('x'); }, '', 'Não deu.').then((v) => { ok = v; });
    await assentar(5); await p;
    expect(ok).toBe(false);
    expect(r.atual.erro).toBe('Não deu.');
    r.atual.limparErro();
    await assentar();
    expect(r.atual.erro).toBe('');
  });

  it('sem internet nem tenta: avisa da conexão e não chama a ação', async () => {
    definirOnline(false);
    const r = await usar(() => useAcao());
    const acao = vi.fn(async () => {});
    let ok: boolean | undefined;
    const p = r.atual.executar(acao, '', 'Não deu.').then((v) => { ok = v; });
    await assentar(5); await p;
    expect(ok).toBe(false);
    expect(acao).not.toHaveBeenCalled();
    expect(r.atual.erro).toMatch(/conexão/i);
    expect(r.atual.erro).not.toBe('Não deu.');
  });
});

describe('useContextoAnos', () => {
  const anos = [2027];
  const usarContexto = () => usar(() => useContextoAnos(anos));

  it('com internet, traz premissas, tipos e registros e guarda a cópia no aparelho', async () => {
    const r = await usarContexto();
    await esperar(() => !r.atual.carregando, 'o contexto carregar');
    expect(r.atual.erro).toBe('');
    expect(r.atual.premissas.map((p) => p.id)).toContain(ID_PREMISSA);
    expect(r.atual.tipos.length).toBeGreaterThan(0);
    expect(r.atual.registros.length).toBeGreaterThan(0);
    // com 1 ano de margem de cada lado
    expect(lerCache('contexto:2026-01-01:2028-12-31')).not.toBeNull();
  });

  it('sem internet e sem cópia: avisa da conexão e não vai à rede', async () => {
    definirOnline(false);
    const r = await usarContexto();
    await esperar(() => !r.atual.carregando, 'o contexto responder');
    expect(r.atual.erro).toBe(SEM_CONEXAO);
    expect(r.atual.premissas).toEqual([]);
    expect(banco.consultas).toEqual({});
  });

  it('sem internet e com cópia: usa a cópia, sem erro e sem ir à rede', async () => {
    const primeiro = await usarContexto();
    await esperar(() => !primeiro.atual.carregando, 'o contexto carregar');
    await desmontarTudo();
    banco.consultas = {};
    definirOnline(false);
    const r = await usarContexto();
    await esperar(() => !r.atual.carregando, 'o contexto responder');
    expect(r.atual.erro).toBe('');
    expect(r.atual.premissas.map((p) => p.id)).toContain(ID_PREMISSA);
    expect(banco.consultas).toEqual({});
  });

  it('falha de rede com cópia: fica com a cópia; sem cópia: avisa da conexão', async () => {
    const primeiro = await usarContexto();
    await esperar(() => !primeiro.atual.carregando, 'o contexto carregar');
    await desmontarTudo();
    esquecerTipos();
    banco.falhas.premissas = new TypeError('Failed to fetch');
    const comCopia = await usarContexto();
    await esperar(() => !comCopia.atual.carregando, 'o contexto responder');
    expect(comCopia.atual.erro).toBe('');
    expect(comCopia.atual.premissas.length).toBeGreaterThan(0);
    await desmontarTudo();
    limparCacheDeDados();
    const semCopia = await usarContexto();
    await esperar(() => !semCopia.atual.carregando, 'o contexto responder');
    expect(semCopia.atual.erro).toBe(SEM_CONEXAO);
  });

  it('erro do servidor (não é de rede) aparece como erro de carga, não como falta de conexão', async () => {
    banco.falhas.premissas = { message: 'permission denied', code: '42501' };
    const r = await usarContexto();
    await esperar(() => !r.atual.carregando, 'o contexto responder');
    expect(r.atual.erro).not.toBe('');
    expect(r.atual.erro).not.toBe(SEM_CONEXAO);
  });

  it('sair da conta apaga a cópia do contexto', async () => {
    const r = await usarContexto();
    await esperar(() => !r.atual.carregando, 'o contexto carregar');
    limparCacheDeDados();
    expect(lerCache('contexto:2026-01-01:2028-12-31')).toBeNull();
  });
});
