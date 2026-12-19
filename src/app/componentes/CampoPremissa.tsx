import { DIAS_SEMANA_CURTOS, NOMES_MESES } from '../../dominio/datas';
import { NOMES_DIAS } from '../../dominio/motor/contexto';
import type { Campo } from '../../dominio/motor/formulario';
import type { TipoRegistro } from '../../dominio/tipos';

interface Props {
  campo: Campo; // de MODELO_INFO[modelo].campos
  valor: unknown; // lerCampo(parametros, campo.chave)
  tipos: TipoRegistro[]; // para os campos 'tipo' | 'tipos' | 'sequencia'
  aoMudar: (valor: unknown) => void; // o pai faz gravarCampo(parametros, campo.chave, valor)
}

interface DataNomeada { dia: number; mes: number; nome: string }

const DIAS_DO_MES = Array.from({ length: 31 }, (_, i) => i + 1);
const IMPARES = [1, 3, 5, 7, 9, 11];
const TODOS_MESES = Array.from({ length: 12 }, (_, i) => i + 1);

const comoLista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Um campo do formulário de premissa, desenhado conforme `campo.tipo`. */
export default function CampoPremissa({ campo, valor, tipos, aoMudar }: Props) {
  const legenda = `${campo.rotulo}${campo.opcional ? ' (opcional)' : ''}`;
  return (
    <fieldset className="campo-premissa">
      {campo.tipo !== 'booleano' && <legend>{legenda}</legend>}
      {campo.ajuda && <small>{campo.ajuda}</small>}
      <Controle campo={campo} valor={valor} tipos={tipos.filter((t) => t.categoria !== 'informacao')} aoMudar={aoMudar} />
    </fieldset>
  );
}

function Controle({ campo, valor, tipos, aoMudar }: Props) {
  const rotulo = campo.rotulo;
  switch (campo.tipo) {
    case 'tipo':
      return (
        <select aria-label={rotulo} value={typeof valor === 'string' ? valor : ''}
          onChange={(e) => aoMudar(e.target.value || undefined)}>
          <option value="">—</option>
          {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      );
    case 'tipos':
      return (
        <Marcadores itens={tipos.map((t) => ({ valor: t.id, texto: t.nome }))}
          marcados={comoLista<string>(valor)} aoMudar={aoMudar} />
      );
    case 'sequencia':
      return <Sequencia valor={comoLista<string>(valor)} tipos={tipos} aoMudar={aoMudar} />;
    case 'diaSemana':
      return (
        <select aria-label={rotulo} value={typeof valor === 'number' ? valor : ''}
          onChange={(e) => aoMudar(Number(e.target.value))}>
          {typeof valor !== 'number' && <option value="" disabled>—</option>}
          {NOMES_DIAS.map((n, i) => <option key={i} value={i}>{n}</option>)}
        </select>
      );
    case 'dias':
      return (
        <Marcadores itens={DIAS_SEMANA_CURTOS.map((c, i) => ({ valor: i, texto: c, aria: NOMES_DIAS[i] }))}
          marcados={comoLista<number>(valor)} aoMudar={aoMudar} />
      );
    case 'ordinais':
      return (
        <Marcadores itens={[1, 2, 3, 4, 5].map((n) => ({ valor: n, texto: `${n}º` }))}
          marcados={comoLista<number>(valor)} aoMudar={aoMudar} />
      );
    case 'meses':
      return (
        <>
          <Marcadores itens={NOMES_MESES.map((n, i) => ({ valor: i + 1, texto: n.slice(0, 3), aria: n }))}
            marcados={comoLista<number>(valor)} aoMudar={aoMudar} />
          {!campo.opcional && (
            <div className="linha">
              <button type="button" className="secundario" onClick={() => aoMudar(TODOS_MESES)}>Todos</button>
              <button type="button" className="secundario" onClick={() => aoMudar(IMPARES)}>Ímpares</button>
            </div>
          )}
        </>
      );
    case 'numero':
      return (
        <input type="number" aria-label={rotulo} min={campo.min} max={campo.max} step={1}
          value={typeof valor === 'number' ? valor : ''}
          onChange={(e) => aoMudar(e.target.value === '' ? undefined : Number(e.target.value))} />
      );
    case 'mmdd': {
      const [m, d] = typeof valor === 'string' && /^\d{2}-\d{2}$/.test(valor) ? valor.split('-').map(Number) : [1, 1];
      const gravar = (mes: number, dia: number) => aoMudar(`${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`);
      return (
        <div className="linha">
          <DiaMes rotulo={rotulo} dia={d} mes={m} aoMudar={gravar} />
        </div>
      );
    }
    case 'datas':
      return <Datas valor={comoLista<DataNomeada>(valor)} aoMudar={aoMudar} />;
    case 'opcao':
      return (
        <select aria-label={rotulo} value={typeof valor === 'string' ? valor : ''}
          onChange={(e) => aoMudar(e.target.value || undefined)}>
          {campo.opcional ? <option value="">—</option> : typeof valor !== 'string' && <option value="" disabled>—</option>}
          {(campo.opcoes ?? []).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
      );
    case 'booleano':
      return (
        <div className="opcoes">
          <label>
            <input type="checkbox" checked={valor === true} onChange={(e) => aoMudar(e.target.checked || undefined)} />
            {rotulo}
          </label>
        </div>
      );
  }
}

/** Caixas de marcar; devolve os valores marcados na ordem de `itens`. */
function Marcadores<T extends string | number>({ itens, marcados, aoMudar }: {
  itens: { valor: T; texto: string; aria?: string }[];
  marcados: T[];
  aoMudar: (valor: T[]) => void;
}) {
  const alternar = (v: T, marcar: boolean) => {
    const s = new Set(marcados);
    if (marcar) s.add(v); else s.delete(v);
    aoMudar(itens.map((i) => i.valor).filter((x) => s.has(x)));
  };
  return (
    <div className="opcoes">
      {itens.map((i) => (
        <label key={String(i.valor)}>
          <input type="checkbox" aria-label={i.aria} checked={marcados.includes(i.valor)}
            onChange={(e) => alternar(i.valor, e.target.checked)} />
          {i.texto}
        </label>
      ))}
    </div>
  );
}

function Sequencia({ valor, tipos, aoMudar }: { valor: string[]; tipos: TipoRegistro[]; aoMudar: (v: string[]) => void }) {
  const nome = (id: string) => tipos.find((t) => t.id === id)?.nome ?? '(tipo removido)';
  const mover = (i: number, delta: number) => {
    const j = i + delta;
    if (j < 0 || j >= valor.length) return;
    const nova = [...valor];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    aoMudar(nova);
  };
  const restantes = tipos.filter((t) => !valor.includes(t.id));
  return (
    <>
      <ol>
        {valor.map((id, i) => (
          <li key={id}>
            <span className="linha">
              {nome(id)}
              <button type="button" className="secundario" aria-label={`Subir ${nome(id)}`}
                disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
              <button type="button" className="secundario" aria-label={`Descer ${nome(id)}`}
                disabled={i === valor.length - 1} onClick={() => mover(i, 1)}>↓</button>
              <button type="button" className="secundario" aria-label={`Remover ${nome(id)}`}
                onClick={() => aoMudar(valor.filter((x) => x !== id))}>Remover</button>
            </span>
          </li>
        ))}
      </ol>
      {restantes.length > 0 && (
        <select aria-label="Acrescentar à sequência" value=""
          onChange={(e) => e.target.value && aoMudar([...valor, e.target.value])}>
          <option value="">Acrescentar…</option>
          {restantes.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      )}
    </>
  );
}

function DiaMes({ rotulo, dia, mes, aoMudar }: {
  rotulo: string; dia: number; mes: number; aoMudar: (mes: number, dia: number) => void;
}) {
  return (
    <>
      <select aria-label={`${rotulo}: dia`} value={dia} onChange={(e) => aoMudar(mes, Number(e.target.value))}>
        {DIAS_DO_MES.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <select aria-label={`${rotulo}: mês`} value={mes} onChange={(e) => aoMudar(Number(e.target.value), dia)}>
        {NOMES_MESES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
      </select>
    </>
  );
}

function Datas({ valor, aoMudar }: { valor: DataNomeada[]; aoMudar: (v: DataNomeada[]) => void }) {
  const trocar = (i: number, p: Partial<DataNomeada>) => aoMudar(valor.map((d, j) => (j === i ? { ...d, ...p } : d)));
  return (
    <>
      {valor.map((d, i) => (
        <div className="linha" key={i}>
          <DiaMes rotulo={`Data ${i + 1}`} dia={d.dia} mes={d.mes} aoMudar={(mes, dia) => trocar(i, { mes, dia })} />
          <input aria-label={`Nome da data ${i + 1}`} placeholder="Nome" value={d.nome}
            onChange={(e) => trocar(i, { nome: e.target.value })} />
          <button type="button" className="secundario" onClick={() => aoMudar(valor.filter((_, j) => j !== i))}>Remover</button>
        </div>
      ))}
      <button type="button" className="secundario" onClick={() => aoMudar([...valor, { dia: 1, mes: 1, nome: '' }])}>+ Data</button>
    </>
  );
}
