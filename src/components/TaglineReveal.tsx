import { useEffect, useRef, useState } from 'react';

interface TaglineRevealProps {
  lines: string[];
}

export function TaglineReveal({ lines }: TaglineRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  const entries = lines.map((line, lineIndex) => ({
    line,
    words: line.split(' '),
    offset: lines.slice(0, lineIndex).reduce((sum, previous) => sum + previous.split(' ').length, 0),
  }));

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { threshold: 0.05, rootMargin: '0px 0px 60px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={ref} className={`tagline-reveal ${visible ? 'is-visible' : ''}`}>
      {entries.map(({ line, words, offset }) => <div className="tagline-line" key={line}>
        {words.map((word, index) => {
          const wordIndex = offset + index;
          const delay = Math.min(wordIndex * 60, 400);
          return <span className="tagline-word" style={{ transitionDelay: `${delay}ms` }} key={`${word}-${wordIndex}`}>{word}</span>;
        })}
      </div>)}
    </div>
  );
}
