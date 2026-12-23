import { expect, test } from 'vitest';
import {
  acessoParaAbrir, apagarSessaoGuardada, decidirAcesso, uidDaSessaoGuardada, type Acesso,
} from '../../src/app/sessaoOffline';

const a: Acesso = {
  usuario: { id: 'u1', nome: 'Ana', email: 'a@x', nivel_id: 1, ativo: true, convite_id: null, criado_em: '' },
  nivel: { id: 1, nome: 'Mestre Representante', tipo: 'edicao', horizonte_meses: null, ve_nao_confirmados: true },
};

function memoria(inicial: Record<string, string>): Storage {
  const m = new Map(Object.entries(inicial));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
  };
}

test('com resposta do servidor, vale a resposta', () => {
  expect(decidirAcesso('u1', { tipo: 'ok', acesso: a }, null)).toEqual({ acesso: a, offline: false, falhou: false });
  expect(decidirAcesso('u1', { tipo: 'ok', acesso: null }, a)).toEqual({ acesso: null, offline: false, falhou: false });
  expect(decidirAcesso(null, { tipo: 'ok', acesso: null }, a)).toEqual({ acesso: null, offline: false, falhou: false });
});

test('sem rede e com sessão, usa a cópia do aparelho', () => {
  expect(decidirAcesso('u1', { tipo: 'rede' }, a)).toEqual({ acesso: a, offline: true, falhou: false });
  expect(decidirAcesso(null, { tipo: 'rede' }, a, true)).toEqual({ acesso: a, offline: true, falhou: false });
});

test('erro do servidor com sessão não manda para o login: usa a cópia e avisa, ou pede para tentar de novo', () => {
  expect(decidirAcesso('u1', { tipo: 'erro' }, a)).toEqual({ acesso: a, offline: false, falhou: true });
  expect(decidirAcesso('u1', { tipo: 'erro' }, null)).toEqual({ acesso: null, offline: false, falhou: true });
  // sem rede e sem cópia: entrar de novo também não funcionaria
  expect(decidirAcesso('u1', { tipo: 'rede' }, null)).toEqual({ acesso: null, offline: false, falhou: true });
});

test('não usa a cópia de outro usuário nem sem sessão', () => {
  expect(decidirAcesso('u2', { tipo: 'rede' }, a).acesso).toBeNull();
  expect(decidirAcesso('u2', { tipo: 'erro' }, a).acesso).toBeNull();
  expect(decidirAcesso(null, { tipo: 'rede' }, a, false)).toEqual({ acesso: null, offline: false, falhou: false });
  expect(decidirAcesso(null, { tipo: 'erro' }, a)).toEqual({ acesso: null, offline: false, falhou: false });
});

test('lê o usuário da sessão guardada pelo supabase-js sem esperar o cliente', () => {
  const s = memoria({ 'calmr:x': '1', 'sb-abc-auth-token': JSON.stringify({ access_token: 't', user: { id: 'u1' } }) });
  expect(uidDaSessaoGuardada(s)).toBe('u1');
  expect(uidDaSessaoGuardada(memoria({}))).toBeNull();
  expect(uidDaSessaoGuardada(memoria({ 'sb-abc-auth-token': 'quebrado' }))).toBeNull();
});

test('abre na hora só com a cópia da mesma pessoa da sessão guardada', () => {
  expect(acessoParaAbrir(a, 'u1')).toBe(a);
  expect(acessoParaAbrir(a, 'u2')).toBeNull();
  expect(acessoParaAbrir(a, null)).toBeNull();
  expect(acessoParaAbrir(null, 'u1')).toBeNull();
});

test('sair apaga a sessão guardada, mesmo sem o cliente responder', () => {
  const s = memoria({ 'sb-abc-auth-token': '{}', 'sb-abc-auth-token-code-verifier': 'v', 'calmr:dica-instalar-fechada': '1' });
  apagarSessaoGuardada(s);
  expect(s.getItem('sb-abc-auth-token')).toBeNull();
  expect(s.getItem('sb-abc-auth-token-code-verifier')).toBeNull();
  expect(s.getItem('calmr:dica-instalar-fechada')).toBe('1');
});
