import { describe, expect, it } from 'vitest';
import { fetchComPrazo } from '../../src/dados/fetchComPrazo';
import { ehErroDeRede } from '../../src/app/erroDeRede';

const ok = async () => new Response('[]', { status: 200 });

describe('fetchComPrazo', () => {
  it('sem internet falha na hora, como erro de rede que o postgrest não repete (AbortError)', async () => {
    let chamou = false;
    const f = fetchComPrazo(async () => { chamou = true; return ok(); }, 1000, () => false);
    const e = await f('https://x/rest/v1/r').catch((x) => x);
    expect(chamou).toBe(false);
    expect(e.name).toBe('AbortError');
    expect(ehErroDeRede(e, true)).toBe(true);
  });

  it('passou do prazo: falha como erro de rede', async () => {
    const lento: typeof fetch = (_u, init) => new Promise((_, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    });
    const t0 = Date.now();
    const e = await fetchComPrazo(lento, 50, () => true)('https://x').catch((x) => x);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(e.message).toMatch(/Failed to fetch \(prazo\)/);
  });

  it('com internet e resposta a tempo, devolve a resposta', async () => {
    const r = await fetchComPrazo(ok, 1000, () => true)('https://x');
    expect(r.status).toBe(200);
  });

  it('cancelamento de quem chamou continua sendo cancelamento (não vira prazo)', async () => {
    const lento: typeof fetch = (_u, init) => new Promise((_, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    });
    const c = new AbortController();
    const p = fetchComPrazo(lento, 5000, () => true)('https://x', { signal: c.signal }).catch((x) => x);
    c.abort();
    const e = await p;
    expect(e.message).not.toMatch(/prazo/);
  });
});
