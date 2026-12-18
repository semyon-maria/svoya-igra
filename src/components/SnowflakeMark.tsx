import type { SVGProps } from 'react';

export function SnowflakeMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" data-brand-snowflake {...props}>
      {[0, 60, 120].map((rotation) => (
        <g key={rotation} transform={`rotate(${rotation} 24 24)`}>
          <path d="M24 4v40" />
          <path d="m24 12-5-5m5 5 5-5M24 36l-5 5m5-5 5 5" />
          <circle cx="24" cy="4" r="1.35" fill="currentColor" stroke="none" />
          <circle cx="24" cy="44" r="1.35" fill="currentColor" stroke="none" />
        </g>
      ))}
      <path d="m24 19 4.4 2.5v5L24 29l-4.4-2.5v-5L24 19Z" fill="currentColor" stroke="none" />
    </svg>
  );
}
