import { useEffect, useMemo } from 'react';
import { motion } from 'motion/react';

const COLORS = [
  'var(--ref-purple)',
  'var(--ref-orange)',
  'var(--ref-yellow)',
  'var(--ref-purple-light)',
  'var(--ref-green)',
];

type Particle = {
  id: number;
  x: number;
  y: number;
  rotate: number;
  color: string;
  size: number;
  driftX: number;
  driftY: number;
};

export function ShowcaseConfetti({
  active,
  onComplete,
}: {
  active: boolean;
  onComplete?: () => void;
}) {
  const particles = useMemo<Particle[]>(() => {
    if (!active) return [];
    return Array.from({ length: 18 }, (_, index) => ({
      id: index,
      x: 40 + Math.random() * 20,
      y: 10 + Math.random() * 15,
      rotate: Math.random() * 360,
      color: COLORS[index % COLORS.length] ?? COLORS[0],
      size: 5 + Math.random() * 5,
      driftX: (Math.random() - 0.5) * 120,
      driftY: 60 + Math.random() * 80,
    }));
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => onComplete?.(), 1200);
    return () => window.clearTimeout(timer);
  }, [active, onComplete]);

  if (!active || particles.length === 0) return null;

  return (
    <div className="ref-confetti-burst" aria-hidden>
      {particles.map((particle) => (
        <motion.span
          key={particle.id}
          className="ref-confetti-particle"
          style={{
            left: `${particle.x}%`,
            top: `${particle.y}%`,
            width: particle.size,
            height: particle.size * 0.55,
            background: particle.color,
          }}
          initial={{ opacity: 1, scale: 0.4, rotate: particle.rotate }}
          animate={{
            opacity: [1, 1, 0],
            scale: [0.4, 1, 0.8],
            x: particle.driftX,
            y: particle.driftY,
            rotate: particle.rotate + 180,
          }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}
