import type { Premissa } from '../../../src/dominio/motor/tipos';
import { T, premissa } from './fixtures';

/** Espelho em TypeScript das premissas cadastradas pela migração 20261219000005 (+ nomes da 000006, Escala Anual aceita na 000008, dia livre do Quadro na 000009 da Instrutiva na 000010 da Transmissão na 000011, Direção sexta ou sábado na 000012, sábado livre da Instrutiva desejável na 000014, primeira Instrutiva desejável na 000015, dia livre obrigatório de Extra, Caráter Instrutivo e Direção na 000017, uma sessão por dia e Escala suspensa perto da Escala Anual na 000018). */
export function premissasIniciais(): Premissa[] {
  const p = (ordem: number, ...args: Parameters<typeof premissa>): Premissa =>
    ({ ...premissa(args[0], args[1], args[2], args[3], `seed-${ordem}`), ordem, descricao: `premissa ${ordem}` });
  return [
    p(5, 'uma_sessao_por_dia', null, {}),
    p(10, 'recorrencia_mensal', T.escala, { diaSemana: 6, ocorrencias: [1, 3], tiposAceitos: [T.transmissao, T.anual] }),
    p(11, 'suspensao_perto', T.escala, { tipoReferenciaId: T.anual, dias: 2 }, 'preferencia'),
    p(20, 'proximidade_alvo', T.transmissao, { tipoOrigemId: T.escala, dia: 22, tolerancia: 3, meses: [1, 3, 5, 7, 9, 11] }),
    p(21, 'condicao_livre', T.transmissao, { exige: 'proprio_dia' }),
    p(30, 'data_fixa_anual', T.anual, { datas: [
      { dia: 6, mes: 1, nome: 'Sessão de Reis' }, { dia: 10, mes: 2, nome: 'Aniversário Mestre Gabriel' },
      { dia: 27, mes: 3, nome: 'Ressurreição do Mestre' }, { dia: 23, mes: 6, nome: 'Sessão de São João' },
      { dia: 22, mes: 7, nome: 'Recriação da UDV' }, { dia: 10, mes: 9, nome: 'Aniversário do Núcleo Samaúma' },
      { dia: 1, mes: 11, nome: 'Confirmação da UDV no Astral Superior' }, { dia: 24, mes: 12, nome: 'Sessão de Natal' }] }),
    p(40, 'recorrencia_mensal', T.casal, { diaSemana: 6, ocorrencias: [5], apenasReservar: true }),
    p(41, 'dia_semana', T.casal, { dias: [6], ocorrencias: [5] }),
    p(42, 'frequencia_minima', T.casal, { quantidade: 1, periodo: 'semestre' }),
    p(50, 'frequencia_minima', T.extra, { quantidade: 1, periodo: 'bimestre', excetoSe: { tipoId: T.transmissao, naoNoSabado: [1, 3] } }, 'preferencia'),
    p(51, 'dia_semana', T.extra, { dias: [4] }, 'preferencia'),
    p(52, 'condicao_livre', T.extra, { exige: 'proprio_dia' }),
    p(60, 'frequencia_minima', T.ci, { quantidade: 1, periodo: 'ano' }),
    p(61, 'janela_primeira', T.ci, { de: '01-01', ate: '06-30' }, 'preferencia'),
    p(62, 'dia_semana', T.ci, { dias: [5, 6] }, 'preferencia'),
    p(63, 'condicao_livre', T.ci, { exige: 'fim_de_semana' }, 'preferencia'),
    p(64, 'condicao_livre', T.ci, { exige: 'proprio_dia' }),
    p(70, 'janela_primeira', T.instrutiva, { de: '02-20', ate: '03-10' }, 'preferencia'),
    p(71, 'ordem_primeiras', null, { sequencia: [T.ci, T.instrutiva], intervaloMin: 14, intervaloMax: 31 }, 'desejavel'),
    p(80, 'intervalo', T.instrutiva, { minimo: 60, maximo: 80 }),
    p(81, 'intervalo', T.instrutiva, { minimo: 60, maximo: 75 }, 'preferencia'),
    p(90, 'dia_semana', T.instrutiva, { dias: [0] }),
    p(91, 'condicao_livre', T.instrutiva, { exige: 'dia_anterior' }, 'desejavel'),
    p(92, 'excecao_limitada', T.instrutiva, { tiposSituacao: [T.escala], maximoPorAno: 1 }, 'preferencia'),
    p(93, 'condicao_livre', T.instrutiva, { exige: 'proprio_dia' }),
    p(100, 'janela_primeira', T.direcao, { de: '01-01', ate: '02-28' }),
    p(101, 'janela_primeira', T.direcao, { de: '02-01', ate: '02-15' }, 'preferencia'),
    p(102, 'intervalo', T.direcao, { minimo: 75, maximo: 105 }, 'preferencia'),
    p(103, 'dia_semana', T.direcao, { dias: [5, 6] }, 'preferencia'),
    p(104, 'condicao_livre', T.direcao, { exige: 'proprio_dia' }),
    p(110, 'dia_semana', T.quad, { dias: [4] }),
    p(111, 'janela_primeira', T.quad, { de: '01-01', ate: '02-15' }, 'preferencia'),
    p(112, 'intervalo', T.quad, { minimo: 45, maximo: 75 }, 'preferencia'),
    p(113, 'condicao_livre', T.quad, { exige: 'proprio_dia' }),
    p(120, 'ordem_primeiras', null, { sequencia: [T.quad, T.direcao, T.ci] }),
    p(130, 'frequencia_minima', null, { quantidade: 1, periodo: 'mes', alvo: 'fim_de_semana_livre' }),
  ];
}
