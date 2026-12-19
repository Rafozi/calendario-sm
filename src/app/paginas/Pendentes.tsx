import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listarTipos } from '../../dados/cadastros';
import { definirStatus, listarPendentes } from '../../dados/geracao';
import { NOMES_MESES, deISO, formatarDataCurta } from '../../dominio/datas';
import type { Registro, TipoRegistro } from '../../dominio/tipos';
import { corDoRegistro } from '../../dominio/visual';

interface Grupo { chave: string; rotulo: string; itens: Registro[] }

function agruparPorMes(regs: Registro[]): Grupo[] {
  const grupos: Grupo[] = [];
  for (const r of regs) {
    const { ano, mes } = deISO(r.data);
    const chave = `${ano}-${mes}`;
    let g = grupos.find((x) => x.chave === chave);
    if (!g) { g = { chave, rotulo: `${NOMES_MESES[mes - 1]} de ${ano}`, itens: [] }; grupos.push(g); }
    g.itens.push(r);
  }
  return grupos;
}

export default function Pendentes() {
  const navegar = useNavigate();
  const [pendentes, setPendentes] = useState<Registro[]>([]);
  const [tipos, setTipos] = useState<TipoRegistro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [erroSalvar, setErroSalvar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());

  const recarregar = useCallback(async () => {
    try {
      const lista = await listarPendentes();
      setPendentes(lista);
      setSelecionados((s) => new Set([...s].filter((id) => lista.some((r) => r.id === id))));
      setErro(false);
    } catch {
      setErro(true);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    listarTipos().then(setTipos).catch(() => setTipos([]));
    recarregar();
  }, [recarregar]);

  const grupos = useMemo(() => agruparPorMes(pendentes), [pendentes]);
  const tipoDe = (id: string) => tipos.find((t) => t.id === id);

  async function aplicar(ids: string[], status: 'confirmado' | 'descartado') {
    if (ids.length === 0) return;
    if (status === 'descartado'
      && !confirm(`Descartar ${ids.length} registro(s)? O motor não vai sugerir a mesma data de novo.`)) return;
    setSalvando(true);
    try {
      await definirStatus(ids, status);
      setErroSalvar(false);
      setSelecionados((s) => new Set([...s].filter((id) => !ids.includes(id))));
    } catch {
      setErroSalvar(true);
    } finally {
      setSalvando(false);
      await recarregar();
    }
  }

  function alternar(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  const sel = [...selecionados];

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Registrar</h1>
      <button type="button" onClick={() => navegar('/registrar/novo')}>+ Novo registro</button>

      <h2 style={{ fontSize: '1.1rem', marginTop: '1rem' }}>Pendentes ({pendentes.length})</h2>
      {erroSalvar && <p className="aviso">Não foi possível salvar. Tente de novo.</p>}
      {carregando ? <p className="carregando">Carregando…</p>
        : erro ? <p className="aviso">Não foi possível carregar os pendentes.</p>
        : pendentes.length === 0 ? <p>Nenhum registro pendente.</p>
        : <>
          {sel.length > 0 && (
            <div className="barra-selecao">
              <button disabled={salvando} onClick={() => aplicar(sel, 'confirmado')}>Confirmar selecionados ({sel.length})</button>
              <button className="secundario" disabled={salvando} onClick={() => aplicar(sel, 'descartado')}>Descartar selecionados ({sel.length})</button>
            </div>
          )}
          {grupos.map((g) => (
            <div key={g.chave}>
              <h3 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
                {g.rotulo}
                <button className="secundario" disabled={salvando}
                  onClick={() => aplicar(g.itens.map((r) => r.id), 'confirmado')}>Confirmar o mês</button>
              </h3>
              {g.itens.map((r) => {
                const dataCurta = formatarDataCurta(r.data);
                return (
                  <div key={r.id} className="pendente-linha">
                    <input type="checkbox" checked={selecionados.has(r.id)} onChange={() => alternar(r.id)}
                      aria-label={`Selecionar ${r.titulo} em ${dataCurta}`} />
                    <span>
                      {dataCurta}{r.hora ? ` ${r.hora.slice(0, 5)}` : ''} ·{' '}
                      <span className="bolinha" style={{ background: corDoRegistro(r, tipoDe(r.tipo_id)) }} />
                      <strong>{r.titulo}</strong>
                    </span>
                    {r.descricao && <span className="motivo">{r.descricao}</span>}
                    <span className="acoes">
                      <button disabled={salvando} onClick={() => aplicar([r.id], 'confirmado')}>Confirmar</button>
                      <button type="button" className="secundario" onClick={() => navegar(`/registrar/${r.id}`)}>Mover</button>
                      <button className="secundario" disabled={salvando} onClick={() => aplicar([r.id], 'descartado')}>Descartar</button>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </>}
    </section>
  );
}
