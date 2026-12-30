import { useEffect, useRef, useState } from 'react';

/** Headline whose letters drop into place one after another. Read aloud as one sentence. */
export function Letters({ lines }: { lines: string[] }) {
  let n = 0;
  return (
    <>
      <span className="sr-only">{lines.join(' ')}</span>
      {lines.map((line) => (
        <span key={line} aria-hidden className="block whitespace-nowrap">
          {line.split(' ').map((word, w) => (
            <span key={word} className="inline-block">
              {w > 0 && <span className="inline-block w-[0.24em]" />}
              {[...word].map((char, i) => (
                <span key={i} className="letter" style={{ '--i': n++ } as React.CSSProperties}>
                  {char}
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
    </>
  );
}

/** Section heading whose words rise into view the first time it is seen. */
export function Rise({ children, className = '' }: { children: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <h2 ref={ref} data-seen={seen} className={`rise ${className}`}>
      <span className="sr-only">{children}</span>
      <span aria-hidden>
        {children.split(' ').map((word, i) => (
          <span key={i} className="rise-word">
            <span style={{ '--i': i } as React.CSSProperties}>{word}</span>{' '}
          </span>
        ))}
      </span>
    </h2>
  );
}
