import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, ChevronLeft, ChevronRight, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { listarAniversarios } from '../../dados/cadastros';
import { excluirGeracaoDoAno, gravarSugestoes, listarChavesGeracao, resumoGeracaoDoAno, type ResumoGeracao } from '../../dados/geracao';
import { definirAtiva } from '../../dados/premissas';
import { gravarInformacoes } from '../../dados/registros';
import { informacoesDoAno } from '../../dominio/calculadoras/informacoesDoAno';
import { anoDePlanejamento } from '../../dominio/datas';
import { gerar } from '../../dominio/motor/gerar';
import { MODELO_INFO } from '../../dominio/motor/formulario';
import { NOMES_FORCA, type Alerta, type Premissa } from '../../dominio/motor/tipos';
import { validar } from '../../dominio/motor/validar';
import ListaAlertas from '../componentes/ListaAlertas';
import { useContextoAnos } from '../useContextoAnos';

export default function Premissas() {
  const navegar = useNavigate();
  const [ano, setAno] = useState(() => anoDePlanejamento());
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, recarregar } = useContextoAnos(anos);
  const [erroSalvar, setErroSalvar] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erroGerar, setErroGerar] = useState('');
  const [resultado, setResultado] = useState<{ ano: number; novas: number; confirmadas: number; novasInfos: number; naoSugeridas: Alerta[] } | null>(null);
  const [resumo, setResumo] = useState<ResumoGeracao | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState('');

  const carregarResumo = useCallback(async () => {
    try { setResumo(await resumoGeracaoDoAno(ano)); } catch { setResumo(null); }
  }, [ano]);
  useEffect(() => { setResumo(null); setAviso(''); carregarResumo(); }, [carregarResumo]);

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
      await Promise.all([recarregar(), carregarResumo()]);
      setAviso('');
      setResultado({ ano, novas, novasInfos, naoSugeridas: r.naoSugeridas,
        confirmadas: r.sugestoes.filter((x) => x.status === 'confirmado').length });
    } catch {
      setErroGerar('Não foi possível gerar. Tente de novo.');
    } finally {
      setGerando(false);
    }
  }

  async function excluirAno() {
    if (!resumo) return;
    const partes = [`${resumo.sessoes} sessões (${resumo.confirmadas} confirmadas)`, `${resumo.informacoes} informações`];
    if (!confirm(`Excluir tudo o que o Gerar criou em ${ano}: ${partes.join(' e ')}?\n\n`
      + 'Isso inclui o que você já confirmou, moveu ou descartou. Registros criados à mão continuam. Não dá para desfazer.')) return;
    setExcluindo(true); setErroGerar(''); setResultado(null);
    try {
      const n = await excluirGeracaoDoAno(ano);
      await Promise.all([recarregar(), carregarResumo()]);
      setAviso(`${n} registros de ${ano} excluídos. Você pode gerar de novo quando quiser.`);
    } catch {
      setErroGerar('Não foi possível excluir. Tente de novo.');
    } finally {
      setExcluindo(false);
    }
  }

  const res = resultado?.ano === ano ? resultado : null;
  const temGerado = !!resumo && resumo.sessoes + resumo.informacoes > 0;

  return (
    <section>
      <header className="cabecalho">
        <h1>Premissas</h1>
        <div className="ano-nav">
          <button className="fantasma pequeno icone" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior"><ChevronLeft aria-hidden /></button>
          <strong>{ano}</strong>
          <button className="fantasma pequeno icone" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano"><ChevronRight aria-hidden /></button>
        </div>
      </header>
      {erro && <p className="erro">{erro}</p>}
      {carregando ? <p className="carregando">Carregando…</p> : (
        <>
          <div className="cartao">
            <h2>Gerar {ano}</h2>
            <p className="sutil">Cria as sessões do ano pelas premissas, mais luas, feriados, datas comemorativas e aniversários. Escalas e Escalas Anuais já nascem confirmadas; as outras ficam a confirmar. Pode rodar de novo: nada é duplicado e o que você confirmou, moveu ou descartou não muda.</p>
            {temGerado && (
              <p className="sutil">Já gerado em {ano}: {resumo.sessoes} sessões ({resumo.confirmadas} confirmadas) e {resumo.informacoes} informações.</p>
            )}
            <div className="grupo-botoes">
              <button onClick={gerarAno} disabled={gerando || excluindo}>{gerando ? 'Gerando…' : `Gerar ${ano}`}</button>
              {temGerado && (
                <button type="button" className="perigo" onClick={excluirAno} disabled={gerando || excluindo}>
                  <Trash2 aria-hidden />{excluindo ? 'Excluindo…' : `Excluir ${ano}`}
                </button>
              )}
            </div>
            {erroGerar && <p className="erro">{erroGerar}</p>}
            {aviso && <p className="ok" role="status">{aviso}</p>}
            {res && (
              <>
                <p>
                  {res.novas} sessões criadas ({res.confirmadas} já confirmadas, {res.novas - res.confirmadas} a confirmar) · {res.novasInfos} informações adicionadas.
                  {res.novas > 0 && <>{' '}<Link to="/registrar">Revisar pendentes</Link></>}
                </p>
                {res.naoSugeridas.length > 0 && (
                  <>
                    <h3>Não foi possível sugerir</h3>
                    <ListaAlertas alertas={res.naoSugeridas} />
                  </>
                )}
              </>
            )}
          </div>
          <h2>Alertas de {ano}</h2>
          {alertas.length === 0
            ? <p className="vazio">Nenhum alerta em {ano}.</p>
            : (
              <p className="resumo-alertas">
                <span><CircleAlert aria-hidden size={16} color="var(--erro)" /> {obrig} {obrig === 1 ? 'obrigatório' : 'obrigatórios'}</span>
                <span><TriangleAlert aria-hidden size={16} color="var(--atencao)" /> {alertas.length - obrig} {alertas.length - obrig === 1 ? 'preferência' : 'preferências'}</span>
              </p>
            )}
          {grupos.map(({ p, lista }) => (
            <div key={p.id} className="grupo-tipo">
              <h3>{p.descricao}</h3>
              <ListaAlertas alertas={lista} />
            </div>
          ))}
          <div className="titulo-secao">
            <h2>Premissas cadastradas</h2>
            <button type="button" onClick={() => navegar('/premissas/nova')} aria-label="+ Nova premissa"><Plus aria-hidden /> Nova premissa</button>
          </div>
          {erroSalvar && <p className="erro">{erroSalvar}</p>}
          {porTipo.map((g) => (
            <div key={g.chave} className="grupo-tipo">
              <h3>{g.nome}</h3>
              <div className="lista-linhas">
              {g.lista.map((p) => (
                <div key={p.id} className={`premissa${p.ativa ? '' : ' inativa'}`}>
                  <label className="alvo-toque">
                    <input type="checkbox" role="switch" className="interruptor" checked={p.ativa} aria-label={p.descricao}
                      onChange={(e) => alternar(p.id, e.target.checked)} />
                  </label>
                  <span className="descricao">{p.descricao}
                    <small>
                      <span className={`etiqueta ${p.forca}`}>{NOMES_FORCA[p.forca]}</span>
                      {MODELO_INFO[p.modelo].nome}
                    </small>
                  </span>
                  <button type="button" className="fantasma pequeno" aria-label={`Editar ${p.descricao}`}
                    onClick={() => navegar(`/premissas/${p.id}`)}>Editar</button>
                </div>
              ))}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
