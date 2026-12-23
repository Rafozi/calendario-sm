/**
 * Regra mudada com o ano já gerado (decisão do dono, auditoria 7): a tela avisa quais registros passam a ter alerta,
 * e deixa manter ou refazer só as sugestões pendentes. Mais o retorno do Gerar: avisos do motor, falha no meio e a
 * faixa de versão uma vez só.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { NIVEL_EDICAO, TIPO_INSTRUTIVA, banco, entrarComo, reiniciarBanco } from './apoio/supabaseFalso';
import { esperas, falhasDeGravacao, gravacoes, outraPessoaAltera, reiniciarFiltro } from './apoio/bancoComFiltro';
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
  await assentar(20);
};
const registro = (id: string) => banco.tabelas.registros.find((r) => r.id === id);

const bloco = (ano: number) => document.querySelector(`.impacto-ano[aria-label="Impacto em ${ano}"]`);
const linhaDaRegra = () => document.querySelector(`[data-premissa="${ID_REGRA}"]`)!;
const dialogo = () => document.querySelector('dialog');
const retorno = () => document.querySelector('.retorno-refazer');
const motivo = (data: string) => `Sessão Instrutiva em ${formatarDataCurta(data)}: atende todas as preferências.`;

describe('impacto da mudança de regra em ano já gerado', () => {
  it('ligar a regra: painel com os registros que passam a ter alerta, por grupo, com link; "Manter como está" fecha sem mexer em nada', async () => {
    await abrir('/premissas');
    expect(texto()).toContain('Regra mudada só vale para o que ainda não foi gerado.'); // no cartão Gerar
    await ligarRegra();

    const p = painel()!;
    expect(p.querySelector('h2')!.textContent).toBe('Impacto da mudança');
    expect(p.textContent).toContain(`Regra salva: “${REGRA}”.`);
    expect(p.textContent).toContain(`3 registros de ${ANO} passam a ter alerta com ela.`);
    expect(p.textContent).toContain('Regra mudada só vale para o que ainda não foi gerado.');
    expect([...p.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([String(ANO)]);
    expect([...p.querySelectorAll('h4')].map((h) => h.textContent))
      .toEqual(['Sugestões pendentes (1)', 'Confirmados: ajuste à mão se quiser (2)']);
    const links = [...p.querySelectorAll('.impacto-lista a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/registrar/pendente', '#/registrar/confirmada', '#/registrar/manual']);
    expect(links[0].textContent).toBe(`${formatarDataCurta(SABADOS[0])} · Sessão Instrutiva`);
    expect(p.querySelectorAll('.impacto-alerta')).toHaveLength(3);
    expect(p.querySelector('.impacto-alerta')!.textContent).toMatch(/domingo/);
    expect(p.textContent).toContain('(confirmado)');
    expect(p.textContent).toContain('(lançado à mão)');
    // os botões vêm antes das listas (no celular a decisão fica na primeira tela)
    const botoes = p.querySelector('.grupo-botoes')!;
    expect(botoes.compareDocumentPosition(p.querySelector('.impacto-lista')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // o aviso do interruptor fica junto da linha tocada, com o caminho até o painel
    expect(linhaDaRegra().querySelector('.retorno-linha')!.textContent).toContain(`Regra salva. Ela cria alertas em ${ANO}.`);
    expect(botao('Ver o impacto')).toBeDefined();

    await clicar(botao('Manter como está')!);
    expect(painel()).toBeNull();
    expect(banco.tabelas.registros.map((r) => r.id)).toEqual(['pendente', 'confirmada', 'manual']);
    expect(gravacoes.filter((g) => g.tabela === 'registros')).toEqual([]);
    // os alertas continuam na lista normal de alertas do ano
    expect(texto()).toMatch(new RegExp(`Alertas de ${ANO}`));
  });

  it('Refazer com resultado previsto pior: avisa antes de aplicar; cancelando, nada muda e o painel continua', async () => {
    // nenhuma regra ativa gera Instrutiva: a sugestão sairia e não voltaria
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => dialogo() !== null, 'o diálogo do Refazer', 15000);
    expect(dialogo()!.querySelector('h2')!.textContent).toBe(`O resultado previsto para ${ANO} é pior. Refazer mesmo assim?`);
    const d = dialogo()!.textContent!;
    expect(d).toContain('Nada que está confirmado, lançado à mão ou descartado é alterado.');
    expect(d).toContain('Resultado previsto:');
    expect(d).toContain('Sessão Instrutiva: 3 antes, 2 depois.');
    expect(d).toMatch(new RegExp(`Alertas obrigatórios em ${ANO}: \\d+ antes, \\d+ depois\\.`));
    expect(d).toContain(`Atenção: pelo previsto, ${ANO} fica pior do que está`);
    expect(d).toContain('“Manter como está”');
    expect(botao('Refazer mesmo assim')).toBeDefined();

    await clicar(botao('Cancelar')!);
    expect(gravacoes.filter((g) => g.tabela === 'registros')).toEqual([]);
    expect(banco.tabelas.registros.map((r) => r.id)).toEqual(['pendente', 'confirmada', 'manual']);
    expect(painel()).not.toBeNull();
    expect(botao('Manter como está')).toBeDefined();
  }, 30000);

  it('Refazer aplicado: remove só a pendente, roda o Gerar e diz o saldo de verdade, sem a frase contraditória', async () => {
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => botao('Refazer mesmo assim') !== undefined, 'o diálogo do Refazer', 15000);
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o saldo do Refazer', 20000);

    const r = retorno()!;
    expect(r.getAttribute('role')).toBe('status');
    expect(r.textContent).toMatch(new RegExp(`Refazer de ${ANO} concluído: 1 sugestão saiu e o Gerar criou \\d+ sess(ão|ões)\\.`));
    expect(r.textContent).toContain('Sessão Instrutiva: 3 antes, 2 depois.');
    expect(r.textContent).toMatch(new RegExp(`Alertas obrigatórios em ${ANO}: \\d+ antes, \\d+ depois\\.`));
    expect(r.textContent).toContain(`${ANO} ficou com mais alertas obrigatórios ou menos sessões do que tinha.`);
    expect(r.textContent).toContain(`Os alertas que ficaram estão em Alertas de ${ANO}.`);
    // a frase "só vale para o que ainda não foi gerado" não acompanha o resultado do Refazer
    expect(r.textContent).not.toContain('só vale para o que ainda não foi gerado');
    expect(texto()).not.toMatch(/refeitas? com a regra nova/);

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
    // o ano foi decidido: o painel fecha (os confirmados em conflito continuam em Alertas do ano)
    expect(painel()).toBeNull();
    expect(texto()).toMatch(/sessões criadas/);
    expect(sessionStorage.getItem('premissas:impacto')).toBeNull();
  }, 40000);

  it('alcance: saem todas as pendentes do tipo a partir do primeiro conflito, e as que foram movidas à mão são listadas antes', async () => {
    const [s0, s1, s2, s3] = [0, 7, 15, 21].map((d) => somarDias(SABADOS[0], d)); // sábado, sábado, DOMINGO, sábado
    banco.tabelas.registros = [
      instrutiva('1', somarDias(s0, -7), { status: 'confirmado', descricao: motivo(somarDias(s0, -7)) }), // conflito, mas confirmado
      instrutiva('2', s0, { descricao: motivo(s0) }),
      // o editor trouxe de segunda para sábado: a descrição já acompanha a data nova; quem diz que foi movida é a
      // data que o Gerar gravou (data_gerada, migração 29). As outras não têm a coluna preenchida: método antigo.
      instrutiva('3', s1, { descricao: motivo(s1), data_gerada: somarDias(s1, 2) }),
      instrutiva('4', s2, { descricao: motivo(s2) }), // no domingo: sem alerta, mas sai junto
      instrutiva('5', s3, { descricao: 'combinado com o mestre' }), // descrição reescrita
    ];
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()!.textContent).toContain('Sugestões pendentes (3)');
    expect(painel()!.textContent).toContain(`Sessão Instrutiva: 4 a partir de ${formatarDataCurta(somarDias(s0, -7))}`);
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => dialogo() !== null, 'o diálogo do Refazer', 15000);
    const d = dialogo()!.textContent!;
    expect(d).toContain('1 sugestão que você mudou de dia volta para a data calculada:');
    expect(d).toContain(`Sessão Instrutiva: está em ${formatarDataCurta(s1)}; o Gerar tinha calculado ${formatarDataCurta(somarDias(s1, 2))}.`);
    expect(d).toContain('Em 1 sugestão não dá para saber se a data foi escolhida à mão');
    expect(d).toContain(`Sessão Instrutiva em ${formatarDataCurta(s3)}.`);
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o saldo do Refazer', 20000);
    expect(retorno()!.textContent).toContain('4 sugestões saíram');
    const apagadas = gravacoes.filter((g) => g.tabela === 'registros' && g.operacao === 'delete').flatMap((g) => g.ids);
    expect(apagadas.sort()).toEqual(['2', '3', '4', '5']);
    expect(registro('1')).toMatchObject({ status: 'confirmado', atualizado_em: V1 });
  }, 40000);

  it('sugestão que outra pessoa confirmou com o painel aberto: o Refazer confere de novo e não mexe em nada', async () => {
    await abrir('/premissas');
    await ligarRegra();
    outraPessoaAltera('registros', 'pendente', { status: 'confirmado' });
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => /Não há mais sugestão pendente/.test(texto()), 'o aviso', 15000);
    expect(texto()).toContain(`Não há mais sugestão pendente de ${ANO} para refazer: outra pessoa já decidiu ou alterou as que havia. Nada foi alterado.`);
    expect(dialogo()).toBeNull();
    expect(registro('pendente')).toMatchObject({ status: 'confirmado', data: SABADOS[0] });
    expect(gravacoes.filter((g) => g.tabela === 'registros' && g.operacao === 'delete')).toEqual([]);
  }, 30000);

  it('sugestão que outra pessoa confirmou com o diálogo aberto fica como está, e o saldo conta', async () => {
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => botao('Refazer mesmo assim') !== undefined, 'o diálogo do Refazer', 15000);
    outraPessoaAltera('registros', 'pendente', { status: 'confirmado' });
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o saldo do Refazer', 20000);
    expect(retorno()!.textContent).toContain('0 sugestões saíram');
    expect(retorno()!.textContent).toContain('1 já tinha sido decidida ou alterada por outra pessoa e ficou como estava.');
    expect(registro('pendente')).toMatchObject({ status: 'confirmado', data: SABADOS[0] });
  }, 40000);

  it('Refazer interrompido na remoção: diz que o ano pode ter ficado incompleto e como retomar', async () => {
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => botao('Refazer mesmo assim') !== undefined, 'o diálogo do Refazer', 15000);
    falhasDeGravacao['registros:delete'] = { message: 'TypeError: Failed to fetch' };
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o aviso de interrupção', 15000);
    const r = retorno()!;
    expect(r.getAttribute('role')).toBe('alert');
    expect(r.textContent).toContain(`O Refazer de ${ANO} parou no meio: parte das sugestões já pode ter saído do calendário e o Gerar ainda não rodou. O ano pode ter ficado incompleto.`);
    expect(r.textContent).toContain(`Para retomar, toque em “Gerar ${ANO}”: ele recria o que falta e nada é duplicado.`);
    expect(texto()).not.toContain('Não foi possível refazer as sugestões');
    // o Gerar não rodou, e a decisão continua na tela
    expect(gravacoes.some((g) => g.tabela === 'registros' && g.operacao === 'upsert')).toBe(false);
    expect(painel()).not.toBeNull();
  }, 30000);

  it('Refazer que para no Gerar (depois de remover): mesma explicação, com quantas saíram', async () => {
    await abrir('/premissas');
    await ligarRegra();
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => botao('Refazer mesmo assim') !== undefined, 'o diálogo do Refazer', 15000);
    falhasDeGravacao['registros:upsert'] = { message: 'erro do servidor' };
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o aviso de interrupção', 15000);
    expect(retorno()!.textContent).toContain(`1 sugestão saiu do calendário, mas o Gerar de ${ANO} não terminou. O ano pode ter ficado incompleto.`);
    expect(retorno()!.textContent).toContain(`toque em “Gerar ${ANO}”`);
  }, 30000);

  it('mudança que não cria alerta: aviso curto junto da linha, sem painel', async () => {
    banco.tabelas.registros = banco.tabelas.registros.map((r) => ({ ...r, data: somarDias(r.data as string, 1) })); // domingos
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()).toBeNull();
    expect(linhaDaRegra().querySelector('.retorno-linha')!.textContent)
      .toBe(`Regra salva. Nenhum registro de ${ANO} entra em conflito com ela. Regra mudada só vale para o que ainda não foi gerado.`);
    expect(sessionStorage.getItem('premissas:impacto')).toBeNull();
  });

  it('ano sem nada gerado: nem painel nem aviso', async () => {
    banco.tabelas.registros = banco.tabelas.registros.map((r) => ({ ...r, origem: 'manual', chave_geracao: null }));
    await abrir('/premissas');
    await clicar(interruptor());
    await esperar(() => banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!.ativa === true, 'a regra ligada');
    await assentar(80);
    expect(painel()).toBeNull();
    expect(texto()).not.toMatch(/Regra salva/);
  });

  it('salvar pelo formulário (força de desejável para obrigatória) leva à lista com o painel', async () => {
    Object.assign(banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!, { ativa: true, forca: 'desejavel' });
    await abrir(`/premissas/${ID_REGRA}`);
    await clicar(document.querySelector('input[type="radio"][value="obrigatoria"]')!);
    await clicar(botao('Salvar')!);
    await esperar(() => titulo() === 'Premissas' && painel() !== null, 'a lista com o painel');
    expect(painel()!.textContent).toContain(`Regra salva: “${REGRA}”.`);
    expect(painel()!.textContent).toContain(`3 registros de ${ANO} passam a ter alerta com ela.`);
    // depois de decidir, voltar à tela não confere de novo
    await clicar(botao('Manter como está')!);
    await act(async () => { window.location.hash = '#/'; });
    await esperar(() => titulo() !== 'Premissas', 'sair da tela');
    await act(async () => { history.back(); });
    await esperar(() => titulo() === 'Premissas' && !texto().includes('Carregando…'), 'voltar para Premissas');
    await assentar(50);
    expect(painel()).toBeNull();
  });

  it('mais de 3 afetados: a lista fica recolhida, com "ver todos"', async () => {
    banco.tabelas.registros = Array.from({ length: 8 }, (_, i) => instrutiva(`s${i}`, somarDias(SABADOS[0], 7 * i), {}));
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()!.querySelectorAll('.impacto-lista li')).toHaveLength(3);
    await clicar(botao('ver todos (8)')!);
    expect(painel()!.querySelectorAll('.impacto-lista li')).toHaveLength(8);
  });
});

describe('o painel não some (auditoria 8)', () => {
  it('abrir um registro da lista do painel e voltar: o painel e a escolha continuam, no mesmo ano', async () => {
    // a mudança foi feita olhando o ano seguinte ao padrão
    const noOutroAno = (d: string) => `${ANO + 1}${d.slice(4)}`;
    let sab = noOutroAno(SABADOS[0]);
    while (diaDaSemana(sab) !== 6) sab = somarDias(sab, 1);
    banco.tabelas.registros = [
      instrutiva('pendente', sab, { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO + 1}:1` }),
      instrutiva('confirmada', somarDias(sab, 7), { status: 'confirmado', chave_geracao: `${TIPO_INSTRUTIVA}:${ANO + 1}:2` }),
    ];
    await abrir('/premissas');
    await clicar(document.querySelector('button[aria-label="Próximo ano"]')!);
    await esperar(() => !texto().includes('Carregando…') && document.querySelector('.ano-nav strong')!.textContent === String(ANO + 1), 'o ano seguinte');
    await ligarRegra();
    expect(bloco(ANO + 1)).not.toBeNull();
    const antes = painel()!.textContent;
    expect(JSON.parse(sessionStorage.getItem('premissas:impacto')!)).toMatchObject({ ano: ANO + 1, id: ID_REGRA, anos: [ANO + 1] });

    // toca no registro confirmado ("ajuste à mão se quiser") e volta
    await clicar(painel()!.querySelector('a[href="#/registrar/confirmada"]')!);
    await esperar(() => titulo() !== 'Premissas', 'a tela do registro');
    expect(painel()).toBeNull();
    await act(async () => { history.back(); });
    await esperar(() => titulo() === 'Premissas' && painel() !== null, 'o painel de volta');
    expect(document.querySelector('.ano-nav strong')!.textContent).toBe(String(ANO + 1));
    expect(painel()!.textContent).toBe(antes);
    expect(botao('Refazer as sugestões pendentes')).toBeDefined();
    // nenhuma gravação nova por ter voltado
    expect(gravacoes.filter((g) => g.tabela === 'premissas')).toHaveLength(1);

    // decidir tira a pendência de vez
    await clicar(botao('Manter como está')!);
    expect(painel()).toBeNull();
    expect(sessionStorage.getItem('premissas:impacto')).toBeNull();
  });

  it('registro ajustado à mão sai da lista quando a pessoa volta; trocar de ano deixa um lembrete com o caminho de volta', async () => {
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()!.textContent).toContain(`3 registros de ${ANO} passam a ter alerta com ela.`);
    await act(async () => { window.location.hash = '#/'; });
    await esperar(() => titulo() !== 'Premissas', 'sair da tela');
    outraPessoaAltera('registros', 'manual', { data: somarDias(SABADOS[2], 1) }); // foi para o domingo
    await act(async () => { history.back(); });
    await esperar(() => titulo() === 'Premissas' && painel() !== null && /2 registros/.test(painel()!.textContent!), 'o painel atualizado');
    expect(painel()!.querySelector('a[href="#/registrar/manual"]')).toBeNull();

    await clicar(document.querySelector('button[aria-label="Próximo ano"]')!);
    await esperar(() => !texto().includes('Carregando…') && document.querySelector('.ano-nav strong')!.textContent === String(ANO + 1), 'o ano seguinte');
    expect(painel()).toBeNull();
    expect(texto()).toContain(`Falta decidir o que fazer com a regra mudada em ${ANO}.`);
    await clicar(botao('Ver o impacto')!);
    await esperar(() => painel() !== null, 'o painel de volta');
    expect(document.querySelector('.ano-nav strong')!.textContent).toBe(String(ANO));
  });
});

describe('dois anos gerados (auditoria 8)', () => {
  const noAnoAnterior = () => {
    let sab = `${ANO - 1}-03-01`;
    while (diaDaSemana(sab) !== 6) sab = somarDias(sab, 1);
    return sab;
  };

  it('o painel mostra o ano da tela e o vizinho, cada um com o seu Manter e o seu Refazer', async () => {
    const sab = noAnoAnterior();
    banco.tabelas.registros.push(
      instrutiva('ant-pendente', sab, { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO - 1}:1` }),
      instrutiva('ant-confirmada', somarDias(sab, 7), { status: 'confirmado', chave_geracao: `${TIPO_INSTRUTIVA}:${ANO - 1}:2` }),
    );
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()!.textContent).toContain(`Ela cria alertas em ${ANO - 1} e ${ANO}. Decida um ano de cada vez.`);
    expect([...painel()!.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([String(ANO - 1), String(ANO)]);
    expect(bloco(ANO - 1)!.textContent).toContain(`2 registros de ${ANO - 1} passam a ter alerta com ela.`);
    expect(bloco(ANO)!.textContent).toContain(`3 registros de ${ANO} passam a ter alerta com ela.`);
    expect([...bloco(ANO - 1)!.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['#/registrar/ant-pendente', '#/registrar/ant-confirmada']);
    for (const a of [ANO - 1, ANO]) {
      expect(botao(`Refazer as sugestões pendentes de ${a}`)).toBeDefined();
      expect(botao(`Manter ${a} como está`)).toBeDefined();
    }
    // manter um ano não decide o outro
    await clicar(botao(`Manter ${ANO} como está`)!);
    expect(bloco(ANO)).toBeNull();
    expect(bloco(ANO - 1)).not.toBeNull();
    expect(JSON.parse(sessionStorage.getItem('premissas:impacto')!).anos).toEqual([ANO - 1]);
    // o Refazer do vizinho mexe só no ano dele
    await clicar(botao('Refazer as sugestões pendentes')!);
    await esperar(() => dialogo() !== null, 'o diálogo do Refazer', 15000);
    expect(dialogo()!.querySelector('h2')!.textContent).toContain(String(ANO - 1));
    await clicar(botao('Refazer mesmo assim')!);
    await esperar(() => retorno() !== null, 'o saldo do Refazer', 20000);
    expect(retorno()!.textContent).toContain(`Refazer de ${ANO - 1} concluído: 1 sugestão saiu`);
    expect(registro('ant-pendente')).toBeUndefined();
    expect(registro('pendente')).toMatchObject({ status: 'pendente', atualizado_em: V1 });
    expect(painel()).toBeNull();
  }, 40000);

  it('só o vizinho ganha alerta: a tela mostra o bloco dele e não diz "nenhum registro entra em conflito"', async () => {
    const sab = noAnoAnterior();
    banco.tabelas.registros = [
      ...banco.tabelas.registros.map((r) => ({ ...r, data: somarDias(r.data as string, 1) })), // os do ano da tela: domingos
      instrutiva('ant-pendente', sab, { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO - 1}:1` }),
    ];
    await abrir('/premissas');
    await ligarRegra();
    expect(texto()).not.toMatch(/Nenhum registro .* entra em conflito/);
    expect([...painel()!.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([String(ANO - 1)]);
    expect(bloco(ANO - 1)!.textContent).toContain(`1 registro de ${ANO - 1} passa a ter alerta com ela.`);
    expect(linhaDaRegra().querySelector('.retorno-linha')!.textContent).toContain(`Regra salva. Ela cria alertas em ${ANO - 1}.`);
  });

  it('dois anos gerados e nenhum conflito: o aviso cita os dois', async () => {
    const sab = noAnoAnterior();
    banco.tabelas.registros = [
      ...banco.tabelas.registros.map((r) => ({ ...r, data: somarDias(r.data as string, 1) })),
      instrutiva('ant-pendente', somarDias(sab, 1), { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO - 1}:1` }),
    ];
    await abrir('/premissas');
    await ligarRegra();
    expect(painel()).toBeNull();
    expect(texto()).toContain(`Regra salva. Nenhum registro de ${ANO - 1} e ${ANO} entra em conflito com ela.`);
  });

  it('sugestão pendente do ano vizinho, na virada, não aparece em "Confirmados"', async () => {
    // intervalo mínimo obrigatório: a Instrutiva pendente de dezembro (gerada para o ano anterior) fica a 20 dias da de janeiro
    banco.tabelas.premissas = banco.tabelas.premissas.filter((p) => p.id !== ID_REGRA);
    banco.tabelas.premissas.push({ id: ID_REGRA, modelo: 'intervalo', tipo_alvo_id: TIPO_INSTRUTIVA,
      parametros: { minimo: 60 }, forca: 'obrigatoria', ativa: false, descricao: REGRA, ordem: 30, atualizado_em: V1 });
    banco.tabelas.registros = [
      instrutiva('dezembro', `${ANO - 1}-12-20`, { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO - 1}:6` }),
      instrutiva('janeiro', `${ANO}-01-09`, { chave_geracao: `${TIPO_INSTRUTIVA}:${ANO}:1` }),
    ];
    await abrir('/premissas');
    await ligarRegra();
    const b = bloco(ANO)!;
    const titulos = [...b.querySelectorAll('h4')].map((h) => h.textContent);
    expect(titulos).toContain('Sugestões pendentes (1)');
    expect(titulos).toContain(`Sugestões pendentes de ${ANO - 1} (1)`);
    expect(titulos.some((t) => t!.startsWith('Confirmados'))).toBe(false);
    expect(b.textContent).toContain(`O Refazer de ${ANO} não mexe nelas.`);
  });
});

describe('interruptor da lista de premissas (auditoria 8)', () => {
  it('muda na hora, a lista não vira "Carregando…" e nenhuma linha some enquanto grava e recarrega', async () => {
    await abrir('/premissas');
    const linhas = document.querySelectorAll('[data-premissa]').length;
    let soltar = () => {};
    esperas.premissas = () => new Promise<void>((ok) => { soltar = ok; });
    await clicar(interruptor());
    await assentar(30);
    // gravou e está recarregando (a leitura está presa): o interruptor já mostra o valor novo e a lista continua
    expect((interruptor() as HTMLInputElement).checked).toBe(true);
    expect(texto()).not.toContain('Carregando…');
    expect(document.querySelectorAll('[data-premissa]')).toHaveLength(linhas);
    delete esperas.premissas;
    soltar();
    await esperar(() => painel() !== null, 'o resultado da mudança');
    expect((interruptor() as HTMLInputElement).checked).toBe(true);
    expect(texto()).not.toContain('Carregando…');
  });

  it('gravação recusada: o interruptor volta ao que era e o erro aparece junto dele, não no alto da lista', async () => {
    await abrir('/premissas');
    falhasDeGravacao['premissas:update'] = { message: 'erro do servidor' };
    await clicar(interruptor());
    await esperar(() => document.querySelector('.retorno-linha.erro') !== null, 'o erro');
    const erro = document.querySelector('.retorno-linha.erro')!;
    expect(erro.textContent).toBe('Não foi possível salvar. Tente de novo.');
    expect(erro.getAttribute('role')).toBe('alert');
    expect(erro.closest('[data-premissa]')).toBe(linhaDaRegra());
    expect(document.querySelectorAll('.erro[role="alert"]')).toHaveLength(1);
    await esperar(() => (interruptor() as HTMLInputElement).checked === false, 'o interruptor voltar');
    expect(banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!.ativa).toBe(false);
    expect(texto()).not.toContain('Carregando…');
  });

  it('sem internet: "Sem conexão" junto do interruptor tocado, e ele volta', async () => {
    await abrir('/premissas');
    definirOnline(false);
    await clicar(interruptor());
    await esperar(() => linhaDaRegra().querySelector('.retorno-linha.erro') !== null, 'o erro');
    expect(linhaDaRegra().querySelector('.retorno-linha.erro')!.textContent).toBe('Sem conexão. Tente de novo quando a internet voltar.');
    await esperar(() => (interruptor() as HTMLInputElement).checked === false, 'o interruptor voltar');
    expect(gravacoes.filter((g) => g.tabela === 'premissas')).toEqual([]);
  });

  it('premissa alterada por outra pessoa: recusa, avisa junto da linha e atualiza a lista sem "Carregando…"', async () => {
    await abrir('/premissas');
    outraPessoaAltera('premissas', ID_REGRA, { forca: 'preferencia' });
    await clicar(interruptor());
    await esperar(() => linhaDaRegra().querySelector('.retorno-linha.erro') !== null, 'o erro');
    expect(linhaDaRegra().querySelector('.retorno-linha.erro')!.textContent)
      .toBe('Esta premissa foi alterada por outra pessoa. A lista foi atualizada: confira e tente de novo.');
    expect(texto()).not.toContain('Carregando…');
    await esperar(() => linhaDaRegra().querySelector('.etiqueta')!.textContent === 'Preferência', 'a lista atualizada');
    expect(banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!.ativa).toBe(false);
  });

  it('dois toques seguidos em premissas diferentes: os dois gravam, um de cada vez', async () => {
    await abrir('/premissas');
    const outro = document.querySelector('input.interruptor[aria-label="Escala: 1º e 3º sábado de cada mês."]')!;
    await clicar(interruptor());
    await clicar(outro);
    await esperar(() => gravacoes.filter((g) => g.tabela === 'premissas' && g.operacao === 'update').length === 2, 'as duas gravações');
    await assentar(80);
    expect(banco.tabelas.premissas.find((p) => p.id === ID_REGRA)!.ativa).toBe(true);
    expect(banco.tabelas.premissas.find((p) => p.descricao === 'Escala: 1º e 3º sábado de cada mês.')!.ativa).toBe(false);
    expect(document.querySelector('.retorno-linha.erro')).toBeNull();
  });
});

describe('resumo "Já gerado" (auditoria 8)', () => {
  it('a resposta atrasada de um ano que a pessoa já deixou não aparece no cartão de outro', async () => {
    await abrir('/premissas');
    await esperar(() => texto().includes(`Já gerado em ${ANO}`), 'o resumo do ano');
    // a troca de ano prende as leituras; o resumo do ano seguinte só chega depois de a pessoa já ter voltado
    const soltar: (() => void)[] = [];
    esperas.registros = () => new Promise<void>((ok) => { soltar.push(ok); });
    await clicar(document.querySelector('button[aria-label="Próximo ano"]')!);
    await clicar(document.querySelector('button[aria-label="Ano anterior"]')!);
    delete esperas.registros;
    // solta primeiro as leituras mais novas (as do ano de volta) e por último as do ano que ficou para trás
    for (const ok of soltar.reverse()) { ok(); await assentar(10); }
    await esperar(() => !texto().includes('Carregando…'), 'a tela assentar');
    await assentar(50);
    expect(document.querySelector('.ano-nav strong')!.textContent).toBe(String(ANO));
    expect(texto()).toContain(`Já gerado em ${ANO}: 2 sessões`);
    expect(botao(`Excluir ${ANO}`)).toBeDefined();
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
