import { useState, type FormEvent } from 'react';
import { excluirAniversario, listarAniversarios, listarTipos, salvarAniversario } from '../../../dados/cadastros';
import { sincronizarAniversarios } from '../../../dados/registros';
import { validarAniversario } from '../../../dominio/aniversario';
import { useConfirmacao } from '../../componentes/Confirmacao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

export default function Aniversarios() {
  const carga = useCarregar(listarAniversarios);
  const lista = carga.dados ?? [];
  const acao = useAcao();
  const [nome, setNome] = useState('');
  // A data é escolhida no calendário do navegador (dia, mês e ano), mas do aniversário só valem o dia e o mês:
  // o ano escolhido é ignorado e não é gravado.
  const [data, setData] = useState('');
  const partes = /^\d{4,}-(\d{2})-(\d{2})$/.exec(data);
  const dia = partes ? Number(partes[2]) : 0;
  const mes = partes ? Number(partes[1]) : 0;
  const [dialogo, confirmar] = useConfirmacao();
  const [tentou, setTentou] = useState(false);
  const erroData = partes ? validarAniversario(dia, mes) : 'Escolha a data do aniversário.';
  // o calendário dos anos já gerados acompanha o cadastro: sem isto, o aniversário só aparecia depois de rodar o
  // "Gerar informações do ano" de novo
  const [calendario, setCalendario] = useState<{ texto: string; falhou: boolean } | null>(null);
  async function levarAoCalendario() {
    try {
      const [anivs, tipos] = await Promise.all([listarAniversarios(), listarTipos()]);
      const anos = await sincronizarAniversarios(anivs, tipos);
      setCalendario({ falhou: false, texto: anos.length === 0
        ? 'Vai aparecer no calendário quando as informações do ano forem geradas (Mais › Gerar informações do ano).'
        : `Calendário atualizado (${anos.length === 1 ? anos[0] : `${anos[0]} a ${anos[anos.length - 1]}`}).` });
    } catch {
      setCalendario({ falhou: true, texto: 'O cadastro foi salvo, mas o calendário não foi atualizado.' });
    }
  }
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (erroData) return;
    const ok = await acao.executar(async () => { await salvarAniversario({ nome: nome.trim(), dia, mes }); await carga.recarregar(); await levarAoCalendario(); },
      'Aniversário adicionado.', 'Não foi possível adicionar. Tente de novo.');
    if (ok) { setNome(''); setData(''); setTentou(false); }
  }
  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <h1>Aniversários dos Mestres</h1>
      <form onSubmit={enviar}>
        <label>Nome (como aparece no calendário)<input required placeholder="M. Nome" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Data do aniversário<input type="date" required value={data} aria-invalid={tentou && !!erroData}
          aria-describedby="aniversario-dica" onChange={(e) => setData(e.target.value)} /></label>
        <p id="aniversario-dica" className="sutil">O ano não é guardado: só o dia e o mês.</p>
        {tentou && erroData && <p className="erro" role="alert">{erroData}</p>}
        {!erroData && dia === 29 && mes === 2 && <p className="sutil">Nos anos sem 29 de fevereiro, aparece em 28/02.</p>}
        {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
        <button disabled={acao.ocupado}>Adicionar</button>
      </form>
      {calendario && (
        <p className={calendario.falhou ? 'erro' : 'sutil'} role={calendario.falhou ? 'alert' : 'status'}>
          {calendario.texto}{' '}
          {calendario.falhou && (
            <button type="button" className="fantasma pequeno" disabled={acao.ocupado} onClick={levarAoCalendario}>Tentar de novo</button>
          )}
        </p>
      )}
      <div className="mt-2">
        <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={lista.length === 0} oQue="os aniversários"
          textoVazio="Nenhum aniversário cadastrado ainda." aoTentarDeNovo={carga.tentarDeNovo}>
          <div className="lista-linhas">
            {lista.map((a) => (
              <div key={a.id} className="linha">
                <span className="cresce"><span className="num">{String(a.dia).padStart(2, '0')}/{String(a.mes).padStart(2, '0')}</span> · {a.nome}</span>
                <button type="button" className="fantasma pequeno" disabled={acao.ocupado}
                  onClick={async () => {
                    if (!(await confirmar({ titulo: `Excluir o aniversário de ${a.nome}?`, acao: 'Excluir' }))) return;
                    await acao.executar(async () => { await excluirAniversario(a.id); await carga.recarregar(); await levarAoCalendario(); },
                      'Aniversário excluído.', 'Não foi possível excluir. Tente de novo.');
                  }}>Excluir</button>
              </div>
            ))}
          </div>
        </EstadoCarga>
      </div>
    </section>
  );
}
