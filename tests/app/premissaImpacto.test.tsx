/**
 * Regra mudada com o ano já gerado (decisão do dono, auditoria 7): a tela avisa quais registros passam a ter alerta,
 * e deixa manter ou refazer só as sugestões pendentes. Mais o retorno do Gerar: avisos do motor, falha no meio e a
 * faixa de versão uma vez só.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { NIVEL_EDICAO, TIPO_INSTRUTIVA, banco, entrarComo, reiniciarBanco } from './apoio/supabaseFalso';
import { falhasDeGravacao, gravacoes, outraPessoaAltera, reiniciarFiltro } from './apoio/bancoComFiltro';
import {
  assentar, botao, clicar, definirOnline, desmontarTudo, esperar, montar, prepararNavegador, texto, titulo,
} from './apoio/tela';
import { anoDePlanejamento, diaDaSemana, formatarDataCurta, somarDias } from '../../src/dominio/datas';

vi.mock('../../src/dados/supabase', async () => ({ supabase: (await import('./apoio/bancoComFiltro')).supabaseComFiltro }));
// o motor de verdade, mais um aviso (o campo `avisos` do resultado), para ver a tela mostrá-lo
const avisosDoMotor: string[] = [];
vi.mock('../../src/dominio/motor/gerar', async (original) => {
  const real = await original<typeof import('../../src/dominio/motor/gerar')>();
  return { ...real, gerar: (...args: Parameters<typeof real.gerar>) => {
    const r = real.gerar(...args) as ReturnType<typeof real.gerar> & { avisos?: string[] };
    return { ...r, avisos: [...(r.avisos ?? []), ...avisosDoMotor] };
  } };
});

const { default: App } = await import('../../src/app/App');
const { definirVersaoMinimaParaTeste } = await import('../../src/app/useVersaoMinima');
const { esquecerTipos } = await import('../../src/app/cacheTipos');

const ANO = anoDePlanejamento();
const ID_REGRA = '00000000-0000-4000-8000-0000000000b7';
const REGRA = 'Instrutiva só no domingo.';
const V1 = '2029-01-01T10:00:00.000000+00:00';
// três sábados de março do ano de planejamento
let sabado = `${ANO}-03-01`;
while (diaDaSemana(sabado) !== 6) sabado = somarDias(sabado, 1);
const SABADOS = [sabado, somarDias(sabado, 7), somarDias(sabado, 14)];

const instrutiva = (id: string, data: string, extra: Record<string, unknown>) => ({
  id, tipo_id: TIPO_INSTRUTIVA, data, hora: null, titulo: 'Sessão Instrutiva', descricao: null,
  status: 'pendente', origem: 'motor', chave_geracao: `${TIPO_INSTRUTIVA}:${ANO}:${id}`, atualizado_em: V1, ...extra,
});

beforeEach(() => {
  prepararNavegador();
  definirOnline(true);
  reiniciarBanco();
  reiniciarFiltro();
  avisosDoMotor.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  esquecerTipos();
  definirVersaoMinimaParaTeste(null);
  for (const p of banco.tabelas.premissas) p.atualizado_em = V1;
  // a regra em teste: Instrutiva só no domingo, desligada. Ligada, as Instrutivas de sábado ganham alerta.
  banco.tabelas.premissas.push({ id: ID_REGRA, modelo: 'dia_semana', tipo_alvo_id: TIPO_INSTRUTIVA,
    parametros: { dias: [0] }, forca: 'obrigatoria', ativa: false, descricao: REGRA, ordem: 30, atualizado_em: V1 });
  // ano já gerado: uma sugestão pendente, uma sessão do Gerar confirmada e uma lançada à mão, todas em sábados
  banco.tabelas.registros = [
    instrutiva('pendente', SABADOS[0], {}),
    instrutiva('confirmada', SABADOS[1], { status: 'confirmado' }),
    instrutiva('manual', SABADOS[2], { status: 'confirmado', origem: 'manual', chave_geracao: null }),
  ];
  entrarComo(NIVEL_EDICAO);
});
afterEach(async () => { await desmontarTudo(); });

async function abrir(rota: string): Promise<void> {
  window.location.hash = `#${rota}`;
  await montar(<App />);
  await esperar(() => !texto().includes('Carregando…') && document.querySelector('h1') !== null, `a tela de ${rota} aparecer`);
  await assentar(30);
}
const painel = () => document.querySelector('.impacto-regra');
const interruptor = () => document.querySelector(`input.interruptor[aria-label="${REGRA}"]`)!;
const ligarRegra = async () => {
  await clicar(interruptor());
  await esperar(() => !texto().includes('Carregando…') && (painel() !== null || /Regra salva/.test(texto())), 'o resultado da mudança');
};
const registro = (id: string) => banco.tabelas.registros.find((r) => r.id === id);

describe('impacto da mudança de regra em ano já gerado', () => {
  it('ligar a regra: painel com os registros que passam a ter alerta, por grupo, com link; "Manter como está" fecha sem mexer em nada', async () => {
    await abrir('/premissas');
    expect(texto()).toContain('Regra mudada só vale para o que ainda não foi gerado.'); // no cartão Gerar
    await ligarRegra();

    const p = painel()!;
    expect(p.querySelector('h2')!.textContent).toBe('Impacto da mudança');
    expect(p.textContent).toContain(`3 registros de ${ANO} passam a ter alerta com ela.`);
    expect(p.textContent).toContain('Regra mudada só vale para o que ainda não foi gerado.');
    expect([...p.querySelectorAll('h3')].map((h) => h.textContent))
      .toEqual(['Sugestões pendentes (1)', 'Confirmados: ajuste à mão se quiser (2)']);
    const links = [...p.querySelectorAll('.impacto-lista a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/registrar/pendente', '#/registrar/confirmada', '#/registrar/manual']);
    expect(links[0].textContent).toBe(`${formatarDataCurta(SABADOS[0])} · Sessão Instrutiva`);
    expect(p.querySelectorAll('.impacto-alerta')).toHaveLength(3);
    expect(p.querySelector('.impacto-alerta')!.textContent).toMatch(/domingo/);
    expect(p.textContent).toContain('(confirmado)');
    expect(p.textContent).toContain('(lançado à mão)');

    await clicar(botao('Manter como está')!);
    expect(painel()).toBeNull();
    expect(banco.tabelas.registros.map((r) => r.id)).toEqual(['pendente', 'confirmada', 'manual']);
    expect(gravacoes.filter((g) => g.tabela === 'registros')).toEqual([]);
    // os alertas continuam na lista normal de alertas do ano
    expect(texto()).toMatch(new RegExp(`Alertas de ${ANO}`));
  });

  it('"Refazer as sugestões pendentes": pede confirmação com as contas, remove só a pendente e roda o Gerar', async () => {
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    const dialogo = document.querySelector('dialog')!;
    expect(dialogo.querySelector('h2')!.textContent).toBe(`Refazer 1 sugestão pendente de ${ANO}?`);
    expect(dialogo.textContent).toContain('2 registros confirmados ou lançados à mão ficam como estão.');
    await clicar(botao('Refazer 1 sugestão')!);
    await esperar(() => /1 sugestão refeita com a regra nova\./.test(texto()), 'o aviso de refeito', 15000);

    const apagar = gravacoes.find((g) => g.tabela === 'registros' && g.operacao === 'delete')!;
    // remoção de verdade, só se continua pendente, do Gerar e na versão lida (não é o "descartar")
    expect(apagar.filtros).toEqual({ id: 'pendente', origem: 'motor', status: 'pendente', atualizado_em: V1 });
    expect(apagar.ids).toEqual(['pendente']);
    expect(gravacoes.some((g) => g.tabela === 'registros' && g.operacao === 'update' && (g.linha as { status?: string }).status === 'descartado')).toBe(false);
    expect(registro('confirmada')).toMatchObject({ status: 'confirmado', data: SABADOS[1], atualizado_em: V1 });
    expect(registro('manual')).toMatchObject({ status: 'confirmado', data: SABADOS[2], atualizado_em: V1 });
    // o Gerar rodou depois da remoção
    const ordem = gravacoes.filter((g) => g.tabela === 'registros').map((g) => g.operacao);
    expect(ordem.indexOf('upsert')).toBeGreaterThan(ordem.indexOf('delete'));
    expect(painel()).toBeNull();
    expect(texto()).toMatch(/sessões criadas/);
  }, 30000);

  it('sugestão que outra pessoa confirmou enquanto o painel estava aberto fica como está', async () => {
    await abrir('/premissas');
    await ligarRegra();
    outraPessoaAltera('registros', 'pendente', { status: 'confirmado' });
    await clicar(botao('Refazer as sugestões pendentes')!);
    await clicar(botao('Refazer 1 sugestão')!);
    await esperar(() => /0 sugestões refeitas com a regra nova\. 1 já tinha sido decidida ou alterada por outra pessoa e ficou como estava\./.test(texto()), 'o aviso', 15000);
    expect(registro('pendente')).toMatchObject({ status: 'confirmado', data: SABADOS[0] });
  }, 30000);

  it('mudança que não cria alerta: aviso curto, sem painel', async () => {
    banco.tabelas.registros = banco.tabelas.registros.map((r) => ({ ...r, data: somarDias(r.data as string, 1) })); // domingos
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()).toBeNull();
    expect(texto()).toContain(`Regra salva. Nenhum registro de ${ANO} entra em conflito com ela. Regra mudada só vale para o que ainda não foi gerado.`);
  });

  it('ano sem nada gerado: nem painel nem aviso', async () => {
    banco.tabelas.registros = banco.tabelas.registros.map((r) => ({ ...r, origem: 'manual', chave_geracao: null }));
    await abrir('/premissas');
    await clicar(interruptor());
    await esperar(() => banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!.ativa === true, 'a regra ligada');
    await esperar(() => !texto().includes('Carregando…'), 'a lista recarregar');
    await assentar(30);
    expect(painel()).toBeNull();
    expect(texto()).not.toMatch(/Regra salva/);
  });

  it('salvar pelo formulário (força de desejável para obrigatória) leva à lista com o painel', async () => {
    Object.assign(banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!, { ativa: true, forca: 'desejavel' });
    await abrir(`/premissas/${ID_REGRA}`);
    await clicar(document.querySelector('input[type="radio"][value="obrigatoria"]')!);
    await clicar(botao('Salvar')!);
    await esperar(() => titulo() === 'Premissas' && painel() !== null, 'a lista com o painel');
    expect(painel()!.textContent).toContain(`Regra salva: “${REGRA}”. 3 registros de ${ANO} passam a ter alerta com ela.`);
    // voltar à tela depois não confere de novo: a mudança vale uma vez
    await clicar(botao('Manter como está')!);
    await act(async () => { window.location.hash = '#/'; });
    await esperar(() => titulo() !== 'Premissas', 'sair da tela');
    await act(async () => { history.back(); });
    await esperar(() => titulo() === 'Premissas' && !texto().includes('Carregando…'), 'voltar para Premissas');
    await assentar(50);
    expect(painel()).toBeNull();
  });

  it('mais de 5 afetados: a lista fica recolhida, com "ver todos"', async () => {
    banco.tabelas.registros = Array.from({ length: 8 }, (_, i) => instrutiva(`s${i}`, somarDias(SABADOS[0], 7 * i), {}));
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()!.querySelectorAll('.impacto-lista li')).toHaveLength(5);
    await clicar(botao('ver todos (8)')!);
    expect(painel()!.querySelectorAll('.impacto-lista li')).toHaveLength(8);
  });
});

describe('retorno do Gerar', () => {
  const gerar = () => botao(`Gerar ${ANO}`)!;

  it('mostra cada aviso do motor depois de gerar', async () => {
    avisosDoMotor.push('Instrutiva de dezembro não criada: ficaria a 14 dias da primeira do ano seguinte.');
    await abrir('/premissas');
    await clicar(gerar());
    await esperar(() => /sessões criadas/.test(texto()), 'o resultado do Gerar', 15000);
    const avisos = [...document.querySelectorAll('.cartao p.aviso')].map((p) => p.textContent);
    expect(avisos).toEqual(['Instrutiva de dezembro não criada: ficaria a 14 dias da primeira do ano seguinte.']);
  }, 30000);

  it('falha no meio das gravações: diz que o ano pode ter ficado incompleto', async () => {
    falhasDeGravacao['registros:upsert'] = { message: 'erro do servidor' };
    await abrir('/premissas');
    await clicar(gerar());
    await esperar(() => texto().includes('O ano pode ter ficado incompleto. Toque em Gerar de novo: nada é duplicado.'), 'a mensagem', 15000);
    expect(texto()).not.toContain('Não foi possível gerar');
  }, 30000);

  it('banco exigindo versão maior: a faixa de versão aparece uma vez só, e o Gerar fica bloqueado', async () => {
    banco.tabelas.app_config = [{ chave: 'versao_minima', valor: '9999' }];
    await abrir('/premissas');
    await esperar(() => /versão nova do app/i.test(texto()), 'o aviso de versão nova');
    expect(document.querySelectorAll('.versao-exigida')).toHaveLength(1);
    expect(texto().match(/Há uma versão nova do app/g)).toHaveLength(1);
    expect(texto()).toContain('O Gerar fica bloqueado até o app ser atualizado.');
    expect(gerar().disabled).toBe(true);
  });
});
