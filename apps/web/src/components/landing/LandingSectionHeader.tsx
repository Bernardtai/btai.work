import type { ReactNode } from 'react';

type LandingSectionHeaderProps = {
  eyebrow: ReactNode;
  title: string;
  copy?: string;
  titleId?: string;
};

export function LandingSectionHeader({ eyebrow, title, copy, titleId }: LandingSectionHeaderProps) {
  return (
    <div className="ref-landing-section-head">
      <p className="ref-eyebrow">{eyebrow}</p>
      <h2 id={titleId} className="ref-landing-section-title">
        {title}
      </h2>
      {copy ? <p className="ref-landing-section-copy">{copy}</p> : null}
    </div>
  );
}
