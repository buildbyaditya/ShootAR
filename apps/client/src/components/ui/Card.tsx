import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  accent?: 'none' | 'wolves' | 'eagles' | 'safe' | 'gold';
}

export function Card({ children, className = '', accent = 'none', style, ...rest }: CardProps) {
  const accentStyle =
    accent === 'wolves'
      ? { borderColor: 'rgba(255, 77, 28, 0.6)', boxShadow: '0 12px 32px rgba(255,77,28,0.14)' }
      : accent === 'eagles'
        ? { borderColor: 'rgba(0, 229, 255, 0.55)', boxShadow: '0 12px 32px rgba(0,229,255,0.14)' }
        : accent === 'safe'
          ? { borderColor: 'rgba(0, 230, 118, 0.55)', boxShadow: '0 12px 32px rgba(0,230,118,0.12)' }
          : accent === 'gold'
            ? { borderColor: 'rgba(255, 184, 0, 0.65)', boxShadow: '0 12px 36px rgba(255,184,0,0.16)' }
            : undefined;

  return (
    <div
      className={`hud-panel p-4 sm:p-5 ${className}`}
      style={{ ...accentStyle, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
}
