import { useEffect, useState, type FormEvent } from 'react';
import { listarNiveis } from '../../../dados/cadastros';
import { criarConvite, listarConvites, revogarConvite } from '../../../dados/convites';
import { linkConvite, mensagemWhatsApp, statusConvite, urlWhatsApp } from '../../../dominio/convites';
import type { Convite, Nivel } from '../../../dominio/tipos';
import { useConfirmacao } from '../../componentes/Confirmacao';
import { Voltar } from '../../componentes/Voltar';
import { plural } from '../../../dominio/plural';
import { comRede, mensagemDeFalha } from '../../erroDeRede';

export default function Convites() {
  const [niveis, setNiveis] = useState<Nivel[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [nivelId, setNivelId] = useState(3);
  const [validade, setValidade] = useState(7);
  const [dialogo, confirmar] = useConfirmacao();
  const [maxUsos, setMaxUsos] = useState('');
  const [carregando, setCarregando] = useState(true);
  // erro ao carregar a lista (com "Tentar de novo") e erro de uma ação (gerar, copiar, revogar) são separados
  const [erroCarga, setErroCarga] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const recarregar = async () => {
    try { setConvites(await comRede(listarConvites)); setErroCarga(''); }
    catch { setErroCarga('Não foi possível carregar os convites. Confira a internet.'); }
    finally { setCarregando(false); }
  };
  useEffect(() => { comRede(listarNiveis).then(setNiveis).catch(() => {}); recarregar(); }, []);
  const avisar = (texto: string) => { setAviso(texto); setTimeout(() => setAviso((a) => (a === texto ? '' : a)), 3000); };
  async function tentar(acao: () => Promise<unknown>, ok: string, falha: string) {
    setErro('');
    try { await acao(); avisar(ok); } catch (e) { setErro(mensagemDeFalha(e, falha)); }
  }
  /** Ações que vão ao servidor: sem internet falham na hora (copiar o link não passa por aqui). */
  const tentarNaRede = (acao: () => Promise<unknown>, ok: string, falha: string) => tentar(() => comRede(acao), ok, falha);

  const [agora] = useState(() => new Date());
  const ativos = convites.filter((c) => statusConvite(c, agora) === 'ativo');
  const encerrados = convites.filter((c) => statusConvite(c, agora) !== 'ativo');
  // usados (esgotados), expirados e revogados ficam fora da tela até a pessoa pedir: a lista só cresce
  const [verEncerrados, setVerEncerrados] = useState(false);

  const nomeNivel = (id: number) => niveis.find((n) => n.id === id)?.nome ?? '';
  const link = (c: Convite) => linkConvite(c.token, location.origin, import.meta.env.BASE_URL);
  const ehEdicao = niveis.find((n) => n.id === nivelId)?.tipo === 'edicao';

  async function revogar(c: Convite) {
    const ok = await confirmar({
      titulo: `Revogar o convite de ${nomeNivel(c.nivel_id)}?`,
      texto: 'O link deixa de valer na hora. Quem já se cadastrou continua com acesso.',
      acao: 'Revogar convite',
    });
    if (ok) await tentarNaRede(async () => { await revogarConvite(c.id); await recarregar(); }, 'Convite revogado.', 'Não foi possível revogar. Tente de novo.');
  }

  async function gerar(e: FormEvent) {
    e.preventDefault();
    await tentarNaRede(async () => {
      await criarConvite({ nivel_id: nivelId, validade_dias: validade, max_usos: maxUsos ? Number(maxUsos) : null });
      setMaxUsos(''); await recarregar();
    }, 'Convite gerado.', 'Não foi possível gerar o convite. Tente de novo.');
  }

  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <h1>Convites</h1>
      <form onSubmit={gerar}>
        <label>Perfil
          <select value={nivelId} onChange={(e) => setNivelId(Number(e.target.value))}>
            {niveis.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
          </select>
        </label>
        {ehEdicao ? <p className="aviso">Convite de Edição vale para 1 pessoa e expira em 24h.</p> : <>
          <label>Validade (dias)<input type="number" min={1} max={90} value={validade} onChange={(e) => setValidade(Number(e.target.value))} /></label>
          <label>Limite de cadastros (vazio = sem limite)<input type="number" min={1} value={maxUsos} onChange={(e) => setMaxUsos(e.target.value)} /></label>
        </>}
        <button>Gerar convite</button>
      </form>
      <p className="sutil retorno" role="status" aria-live="polite">{aviso}</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {erroCarga && <p className="erro" role="alert">{erroCarga} <button type="button" className="link" onClick={recarregar}>Tentar de novo</button></p>}
      {carregando && <p className="carregando" role="status">Carregando…</p>}
      {!carregando && !erroCarga && convites.length === 0 && <p className="vazio">Nenhum convite ainda.</p>}
      {ativos.length > 0 && <h2>Ativos</h2>}
      {ativos.map(cartao)}
      {encerrados.length > 0 && (
        <div className="encerrados">
          <button type="button" className="secundario" aria-expanded={verEncerrados} onClick={() => setVerEncerrados((v) => !v)}>
            {verEncerrados ? 'Esconder usados e expirados' : `Mostrar usados e expirados (${encerrados.length})`}
          </button>
          {verEncerrados && encerrados.map(cartao)}
        </div>
      )}
    </section>
  );

  function cartao(c: Convite) {
    const st = statusConvite(c, new Date());
    return (
      <div key={c.id} className="cartao convite">
        <p className="convite-topo"><strong>{nomeNivel(c.nivel_id)}</strong> <span className={`etiqueta st-${st}`}>{st}</span></p>
        <p className="sutil">
          {c.max_usos ? `${c.usos} de ${plural(c.max_usos, 'cadastro')}` : plural(c.usos, 'cadastro')}
          {' · '}{st === 'expirado' ? 'expirou' : 'expira'} em {new Date(c.expira_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
        </p>
        {st === 'ativo' && (
          <div className="grupo-botoes mt-1">
            <button type="button" className="secundario" onClick={() => tentar(() => navigator.clipboard.writeText(link(c)), 'Link copiado.', 'Não foi possível copiar o link.')}>Copiar link</button>
            <a className="botao secundario" href={urlWhatsApp(mensagemWhatsApp(link(c), nomeNivel(c.nivel_id)))} target="_blank" rel="noreferrer">
              Enviar no WhatsApp
            </a>
            <button type="button" className="perigo" onClick={() => revogar(c)}>Revogar</button>
          </div>
        )}
      </div>
    );
  }
}
