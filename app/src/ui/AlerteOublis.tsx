import type { Oubli } from '../domain/allergenesOublies';
import { Icone } from './Icone';

/** Encadré ambre « Allergène peut-être oublié » : chaque allergène évoqué sans être coché, avec ce qui l'évoque. Jamais imprimé. */
export function AlerteOublis({ oublis, aide, onCocher }: { oublis: readonly Oubli[]; aide: string; onCocher?: (allergene: string) => void }) {
  if (!oublis.length) return null;
  return (
    <div className="oubli" role="status">
      <div className="oubli-titre"><Icone nom="alert" taille={16} />{oublis.length > 1 ? 'Allergènes peut-être oubliés' : 'Allergène peut-être oublié'}</div>
      <ul>{oublis.map(o => (
        <li key={o.allergene}>
          <span><strong>{o.allergene}</strong> · d'après {`«\u00a0${o.source}\u00a0»`}</span>
          {onCocher && <button type="button" className="btn btn-g btn-sm" aria-label={`Cocher ${o.allergene}`} onClick={() => { onCocher(o.allergene); }}>Cocher</button>}
        </li>
      ))}</ul>
      <div className="oubli-aide">{aide}</div>
    </div>
  );
}
