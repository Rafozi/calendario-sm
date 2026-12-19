import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listarAniversarios } from '../../dados/cadastros';
import { gravarSugestoes, listarChavesGeracao } from '../../dados/geracao';
import { definirAtiva } from '../../dados/premissas';
import { gravarInformacoes } from '../../dados/registros';
import { informacoesDoAno } from '../../dominio/calculadoras/informacoesDoAno';
import { deISO, hojeBrasil } from '../../dominio/datas';
import { gerar } from '../../dominio/motor/gerar';
import { MODELO_INFO } from '../../dominio/motor/formulario';
import type { Alerta, Premissa } from '../../dominio/motor/tipos';
import { validar } from '../../dominio/motor/validar';
import ListaAlertas from '../componentes/ListaAlertas';
import { useContextoAnos } from '../useContextoAnos';

export default function Premissas() {
  const navegar = useNavigate();
  const [ano, setAno] = useState(() => deISO(hojeBrasil()).ano);
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, recarregar } = useContextoAnos(anos);
  const [erroSalvar, setErroSalvar] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erroGerar, setErroGerar] = useState('');
  const [resultado, setResultado] = useState<{ ano: number; novas: number; novasInfos: number; naoSugeridas: Alerta[] } | null>(null);

  const alertas = useMemo(() => validar({ ano, premissas, tipos, registros }), [ano, premissas, tipos, registros]);
  const obrig = alertas.filter((a) => a.forca === 'obrigatoria').length;
  const grupos = premissas
    .map((p) => ({ p, lista: alertas.filter((a) => a.premissaId === p.id) }))
    .filter((g) => g.lista.length > 0);
  const porTipo = useMemo(() => {
    const mapa = new Map<string, Premissa[]>();
    for (const p of premissas) {
      const k = p.tipo_alvo_id ?? '';
      mapa.set(k, [...(mapa.get(k) ?? []), p]);
    }
    const menor = (l: Premissa[]) => Math.min(...l.map((p) => p.ordem));
    const comTipo = [...mapa.entries()].filter(([k]) => k !== '')
      .map(([k, lista]) => ({ chave: k, nome: tipos.find((t) => t.id === k)?.nome ?? '(tipo removido)', lista }))
      .sort((a, b) => menor(a.lista) - menor(b.lista));
    const semTipo = mapa.get('');
    return semTipo ? [...comTipo, { chave: '__varias__', nome: 'Várias sessões', lista: semTipo }] : comTipo;
  }, [premissas, tipos]);

  async function alternar(id: string, ativa: boolean) {
    setErroSalvar('');
    try { await definirAtiva(id, ativa); await recarregar(); } catch { setErroSalvar('Não foi possível salvar. Tente de novo.'); }
  }

  async function gerarAno() {
    if (!confirm(`Gerar as sugestões de ${ano}?`)) return;
    setGerando(true); setErroGerar(''); setResultado(null);
    try {
      const [anivs, chaves] = await Promise.all([listarAniversarios(), listarChavesGeracao(ano)]);
      const infos = informacoesDoAno(ano, anivs);
      const novasInfos = await gravarInformacoes(infos, tipos);
      const r = gerar({ ano, premissas, tipos, registros }, chaves);
      const novas = await gravarSugestoes(r.sugestoes);
      await recarregar();
      setResultado({ ano, novas, novasInfos, naoSugeridas: r.naoSugeridas });
    } catch {
      setErroGerar('Não foi possível gerar. Tente de novo.');
    } finally {
      setGerando(false);
    }
  }

  const res = resultado?.ano === ano ? resultado : null;

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Premissas</h1>
      <p>
        <button className="secundario" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior">◀</button>
        {' '}<strong>Ano {ano}</strong>{' '}
        <button className="secundario" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano">▶</button>
      </p>
      {erro && <p className="erro">{erro}</p>}
      {carregando ? <p className="carregando">Carregando…</p> : (
        <>
          <div className="painel-alertas">
            <h2 style={{ fontSize: '1.1rem' }}>Gerar {ano}</h2>
            <p>Cria como pendentes as sessões do ano pelas premissas, mais luas, feriados, datas comemorativas e aniversários. Pode rodar de novo: nada é duplicado e o que você confirmou, moveu ou descartou não muda.</p>
            <button onClick={gerarAno} disabled={gerando}>{gerando ? 'Gerando…' : `Gerar ${ano}`}</button>
            {erroGerar && <p className="erro">{erroGerar}</p>}
            {res && (
              <>
                <p>
                  {res.novas} sessões sugeridas como pendentes · {res.novasInfos} informações adicionadas.
                  {res.novas > 0 && <>{' '}<Link to="/registrar">Revisar pendentes</Link></>}
                </p>
                {res.naoSugeridas.length > 0 && (
                  <>
                    <h3 style={{ fontSize: '.95rem', marginBottom: 0 }}>Não foi possível sugerir</h3>
                    <ListaAlertas alertas={res.naoSugeridas} />
                  </>
                )}
              </>
            )}
          </div>
          <h2 style={{ fontSize: '1.1rem' }}>Alertas de {ano}</h2>
          {alertas.length === 0
            ? <p>Nenhum alerta em {ano}.</p>
            : <p>{obrig} obrigatórios · {alertas.length - obrig} preferências</p>}
          {grupos.map(({ p, lista }) => (
            <div key={p.id}>
              <h3 style={{ fontSize: '.95rem', marginBottom: 0 }}>{p.descricao}</h3>
              <ListaAlertas alertas={lista} />
            </div>
          ))}
          <div className="titulo-secao">
            <h2 style={{ fontSize: '1.1rem' }}>Premissas cadastradas</h2>
            <button type="button" onClick={() => navegar('/premissas/nova')}>+ Nova premissa</button>
          </div>
          {erroSalvar && <p className="erro">{erroSalvar}</p>}
          {porTipo.map((g) => (
            <div key={g.chave}>
              <h3 style={{ fontSize: '.95rem', marginBottom: 0 }}>{g.nome}</h3>
              {g.lista.map((p) => (
                <div key={p.id} className={`premissa${p.ativa ? '' : ' inativa'}`}>
                  <input type="checkbox" checked={p.ativa} aria-label={p.descricao}
                    onChange={(e) => alternar(p.id, e.target.checked)} />
                  <span className={`forca ${p.forca}`}>{p.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'}</span>
                  <span className="descricao">{p.descricao}<small>{MODELO_INFO[p.modelo].nome}</small></span>
                  <button type="button" className="secundario" aria-label={`Editar ${p.descricao}`}
                    onClick={() => navegar(`/premissas/${p.id}`)}>Editar</button>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
