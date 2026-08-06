import { Link } from 'react-router-dom';

type LogoSize = 'header' | 'sidebar' | 'showcase-sm' | 'showcase-lg';

const heights: Record<LogoSize, number> = {
  header: 32,
  sidebar: 40,
  'showcase-sm': 24,
  'showcase-lg': 56,
};

interface LogoProps {
  size?: LogoSize;
  to?: string | false;
  className?: string;
}

export function Logo({ size = 'header', to = '/', className = '' }: LogoProps) {
  const height = heights[size];

  const image = (
    <img
      src="/logo.png"
      alt="btai.work"
      width={height}
      height={height}
      className={`block w-auto shrink-0 ${className}`}
      style={{ height, width: 'auto' }}
    />
  );

  if (to !== false) {
    return (
      <Link to={to} className="inline-flex shrink-0 items-center" aria-label="btai.work">
        {image}
      </Link>
    );
  }

  return image;
}
