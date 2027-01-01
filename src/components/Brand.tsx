import { Link, useLocation } from 'react-router';
import { SnowflakeMark } from './SnowflakeMark';

export function Brand({ compact = false }: { compact?: boolean }) {
  const { pathname } = useLocation();

  const handleClick = () => {
    if (pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <Link
      to="/"
      className="brand"
      aria-label="Своя игра — на главную"
      title="На главную страницу"
      onClick={handleClick}
    >
      <span className="brand-mark" aria-hidden="true"><SnowflakeMark /></span>
      <span className="brand-wordmark">
        <span className="brand-name">СВОЯ <b>ИГРА</b></span>
        {!compact && <span className="brand-edition">FRIENDS EDITION</span>}
      </span>
    </Link>
  );
}
