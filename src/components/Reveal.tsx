import { useEffect, useRef, useState, type ReactNode } from 'react';

interface RevealProps {
  children: ReactNode;
  className?: string;
  id?: string;
}

export function Reveal({ children, className = '', id }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { threshold: 0.02, rootMargin: '0px 0px 80px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return <div id={id} ref={ref} className={`reveal ${visible ? 'is-visible' : ''} ${className}`.trim()}>{children}</div>;
}
