import { diferencaDias, somarDias } from '../../datas';
import { alerta, anoDe, conta, fmt, nomeTipo, ocorrencias } from '../contexto';
import type {
  ParamsExcecaoLimitada, ParamsProximidadeAlvo, ParamsIntervalo, ParamsJanelaPrimeira, ParamsOrdemPrimeiras, Validador,
} from '../tipos';

function faixa(min?: number, max?: number): string {
  if (min != null && max != null) return `${min}–${max}`;
  return min != null ? `pelo menos ${min}` : `até ${max}`;
}
const fora = (d: number, min?: number, max?: number) => (min != null && d < min) || (max != null && d > max);

export const intervalo: Validador = (p, ctx) => {
  const { minimo, maximo } = p.parametros as unknown as ParamsIntervalo;
  const nome = nomeTipo(ctx, p.tipo_alvo_id);
  const occ = ocorrencias(ctx, p.tipo_alvo_id);
  // rede de segurança: intervalo obrigatório e nenhuma ocorrência no ano (ex.: o ano ficou sem Instrutiva), a menos
  // que outra premissa obrigatória do tipo (janela da primeira, frequência mínima) já acuse a falta
  if (p.forca === 'obrigatoria' && !occ.some((r) => anoDe(r.data) === ctx.ano)
    && !ctx.premissas.some((x) => x.ativa && x.forca === 'obrigatoria' && x.tipo_alvo_id === p.tipo_alvo_id
      && (x.modelo === 'janela_primeira' || x.modelo === 'frequencia_minima'))) {
    return [alerta(p, 'nenhuma', [], `Nenhuma ${nome} em ${ctx.ano}`, `Registrar as ${nome} de ${ctx.ano}`)];
  }
  return occ.slice(1).flatMap((b, i) => {
    const a = occ[i];
    if (anoDe(b.data) !== ctx.ano) return [];
    const d = diferencaDias(a.data, b.data);
    if (!fora(d, minimo, maximo)) return [];
    const correcao = minimo != null && d < minimo
      ? `Mover a de ${fmt(b.data)} para ${fmt(somarDias(a.data, minimo))} ou depois`
      : `Marcar uma ${nome} até ${fmt(somarDias(a.data, maximo!))}`;
    return [alerta(p, `${a.id}:${b.id}`, [a.id, b.id],
      `${nome}: ${fmt(a.data)} e ${fmt(b.data)} estão a ${d} dias (esperado ${faixa(minimo, maximo)})`, correcao)];
  });
};

export const janelaPrimeira: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsJanelaPrimeira;
  const primeira = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano)[0];
  const de = `${ctx.ano}-${pr.de}`; const ate = `${ctx.ano}-${pr.ate}`;
  if (!primeira) {
    // janela obrigatória e nenhuma ocorrência no ano: o ano ficou sem esse tipo
    if (p.forca !== 'obrigatoria') return [];
    const nome = nomeTipo(ctx, p.tipo_alvo_id);
    return [alerta(p, 'nenhuma', [], `Nenhuma ${nome} em ${ctx.ano}: a primeira deveria ser entre ${fmt(de)} e ${fmt(ate)}`,
      `Registrar uma ${nome} entre ${fmt(de)} e ${fmt(ate)}`)];
  }
  if (primeira.data >= de && primeira.data <= ate) return [];
  return [alerta(p, 'primeira', [primeira.id],
    `Primeira ${nomeTipo(ctx, p.tipo_alvo_id)} do ano em ${fmt(primeira.data)}: esperada entre ${fmt(de)} e ${fmt(ate)}`)];
};

export const ordemPrimeiras: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsOrdemPrimeiras;
  const primeiras = pr.sequencia.map((t) => ocorrencias(ctx, t, ctx.ano)[0]);
  // ordem obrigatória e um tipo sem nenhuma ocorrência no ano: avisa (mesmo com a sequência inteira vazia), a menos que
  // outra premissa obrigatória do tipo (janela da primeira, frequência mínima, intervalo) já acuse a falta
  const faltando = p.forca !== 'obrigatoria' ? [] : pr.sequencia.filter((t, i) => !primeiras[i]
    && !ctx.premissas.some((x) => x.ativa && x.forca === 'obrigatoria' && x.tipo_alvo_id === t
      && (x.modelo === 'janela_primeira' || x.modelo === 'frequencia_minima' || x.modelo === 'intervalo')));
  const nenhuma = faltando.map((t) => alerta(p, `nenhuma:${t}`, [], `Nenhuma ${nomeTipo(ctx, t)} em ${ctx.ano}`));
  return [...nenhuma, ...pr.sequencia.slice(1).flatMap((tb, i) => {
    const a = primeiras[i]; const b = primeiras[i + 1];
    if (!a || !b) return [];
    const nomeA = nomeTipo(ctx, pr.sequencia[i]); const nomeB = nomeTipo(ctx, tb);
    if (b.data <= a.data) {
      return [alerta(p, `${i}`, [a.id, b.id],
        `A primeira ${nomeB} (${fmt(b.data)}) deveria vir depois da primeira ${nomeA} (${fmt(a.data)})`)];
    }
    const d = diferencaDias(a.data, b.data);
    if (pr.intervaloMin == null && pr.intervaloMax == null) return [];
    if (!fora(d, pr.intervaloMin, pr.intervaloMax)) return [];
    return [alerta(p, `${i}`, [a.id, b.id],
      `A primeira ${nomeB} (${fmt(b.data)}) está a ${d} dias da primeira ${nomeA} (esperado ${faixa(pr.intervaloMin, pr.intervaloMax)})`)];
  })];
};

export const excecaoLimitada: Validador = (p, ctx) => {
  const pr = p.parametros as unknown as ParamsExcecaoLimitada;
  const situacao = new Set(pr.tiposSituacao);
  // tipo de origem → tipos que derivam dele por uma premissa de proximidade ativa (Escala → Transmissão)
  const derivados = new Map<string | null, Set<string | null>>();
  for (const x of ctx.premissas) {
    if (!x.ativa || x.modelo !== 'proximidade_alvo') continue;
    const origem = (x.parametros as unknown as ParamsProximidadeAlvo)?.tipoOrigemId;
    derivados.set(origem, (derivados.get(origem) ?? new Set()).add(x.tipo_alvo_id));
  }
  const apos = ocorrencias(ctx, p.tipo_alvo_id, ctx.ano).filter((r) => {
    const antes = somarDias(r.data, -1);
    // A Escala que divide o dia com a Transmissão que deriva dela (a confirmar) não conta: confirmada a Transmissão,
    // as duas viram um registro só, do tipo Transmissão, que nunca contou aqui. Assim o resultado é o mesmo antes e
    // depois de confirmar.
    return ctx.registros.some((x) => x.data === antes && conta(x) && situacao.has(x.tipo_id)
      && !ctx.registros.some((y) => y.data === antes && conta(y) && derivados.get(x.tipo_id)?.has(y.tipo_id)));
  });
  if (apos.length <= pr.maximoPorAno) return [];
  const nomes = pr.tiposSituacao.map((t) => nomeTipo(ctx, t)).join(' ou ');
  return [alerta(p, 'ano', apos.map((r) => r.id),
    `${nomeTipo(ctx, p.tipo_alvo_id)} logo após ${nomes}: ${apos.length} vezes no ano (máximo ${pr.maximoPorAno}): ${apos.map((r) => fmt(r.data)).join(', ')}`)];
};
