import { Link } from 'react-router';
import { SnowflakeMark } from './SnowflakeMark';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="brand" aria-label="Своя игра — на главную">
      <span className="brand-mark" aria-hidden="true"><SnowflakeMark /></span>
      <span className="brand-name">СВОЯ <b>ИГРА</b></span>
      {!compact && <span className="brand-edition">FRIENDS<br />EDITION</span>}
    </Link>
  );
}
