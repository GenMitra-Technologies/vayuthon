import type { ReactNode } from 'react';
import './college-page-header.css';

const pages = [
  { href: '/colleges/', label: 'Directory' },
  { href: '/leaderboard/', label: 'Rankings' },
  { href: '/partner-colleges/', label: 'Become a partner' },
] as const;

interface CollegePageHeaderProps {
  current: typeof pages[number]['href'];
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
}

export default function CollegePageHeader({ current, title, description, children }: CollegePageHeaderProps) {
  return (
    <div className="college-page-header">
      <h1>{title}</h1>
      <p>{description}</p>
      <nav aria-label="College pages">
        {pages.map(({ href, label }) => (
          <a key={href} href={href} className={current === href ? 'btn-builder' : 'btn-builder-white'}
            aria-current={current === href ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {children}
    </div>
  );
}
