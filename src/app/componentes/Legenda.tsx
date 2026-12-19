import { COR_REGIONAL } from '../../dominio/visual';
import type { TipoRegistro } from '../../dominio/tipos';

export default function Legenda({ tipos }: { tipos: TipoRegistro[] }) {
  return (
    <div className="legenda" style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem', fontSize: '.8rem', margin: '.5rem 0' }}>
      {tipos.filter((t) => t.codigo !== 'regional').map((t) => (
        <span key={t.id}><span className="ponto" style={{ background: t.cor, display: 'inline-block' }} /> {t.nome}</span>
      ))}
      <span><span className="ponto" style={{ background: COR_REGIONAL, display: 'inline-block' }} /> Regional</span>
      <span><span className="selo">a confirmar</span> pendente</span>
    </div>
  );
}
