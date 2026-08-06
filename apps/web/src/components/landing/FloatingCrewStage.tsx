import { useCallback, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MiniavsAvatar, SHOWCASE_AI_SEED, SHOWCASE_USER_SEED } from '../avatars/MiniavsAvatar';
import type { Locale } from '../../i18n';
import { t } from '../../i18n';

type FloatingAvatar = {
  id: string;
  seed: string;
  roleKey: string;
  size: number;
  left: string;
  top: string;
  duration: number;
  delay: number;
  drift: number;
  z: number;
};

const FLOATING_AVATARS: FloatingAvatar[] = [
  {
    id: 'creator',
    seed: SHOWCASE_USER_SEED,
    roleKey: 'landing.hero.roleCreator',
    size: 88,
    left: '42%',
    top: '28%',
    duration: 9.5,
    delay: 0,
    drift: 10,
    z: 5,
  },
  {
    id: 'ai',
    seed: SHOWCASE_AI_SEED,
    roleKey: 'landing.hero.roleVision',
    size: 64,
    left: '12%',
    top: '18%',
    duration: 8.2,
    delay: 0.6,
    drift: -12,
    z: 4,
  },
  {
    id: 'animator',
    seed: 'crew-animator',
    roleKey: 'landing.hero.roleAnimator',
    size: 56,
    left: '68%',
    top: '14%',
    duration: 10.4,
    delay: 1.2,
    drift: 14,
    z: 3,
  },
  {
    id: 'writer',
    seed: 'crew-writer',
    roleKey: 'landing.hero.roleWriter',
    size: 52,
    left: '78%',
    top: '48%',
    duration: 7.8,
    delay: 0.3,
    drift: -8,
    z: 4,
  },
  {
    id: 'editor',
    seed: 'crew-editor',
    roleKey: 'landing.hero.roleEditor',
    size: 48,
    left: '8%',
    top: '52%',
    duration: 11.2,
    delay: 1.8,
    drift: 11,
    z: 2,
  },
  {
    id: 'scout',
    seed: 'crew-scout',
    roleKey: 'landing.hero.roleScout',
    size: 44,
    left: '34%',
    top: '62%',
    duration: 8.8,
    delay: 2.1,
    drift: -10,
    z: 3,
  },
  {
    id: 'mixer',
    seed: 'crew-mixer',
    roleKey: 'landing.hero.roleMixer',
    size: 40,
    left: '58%',
    top: '58%',
    duration: 9.8,
    delay: 0.9,
    drift: 9,
    z: 2,
  },
];

type FloatingCrewStageProps = {
  locale: Locale;
  onAvatarInteract?: () => void;
};

export function FloatingCrewStage({ locale, onAvatarInteract }: FloatingCrewStageProps) {
  const reducedMotion = useReducedMotion();
  const [activeRoleKey, setActiveRoleKey] = useState<string | null>(null);

  const showRoleChip = useCallback((roleKey: string) => {
    setActiveRoleKey(roleKey);
    window.setTimeout(() => {
      setActiveRoleKey((current) => (current === roleKey ? null : current));
    }, 1400);
  }, []);

  const onAvatarTap = useCallback(
    (roleKey: string) => {
      showRoleChip(roleKey);
      onAvatarInteract?.();
    },
    [onAvatarInteract, showRoleChip],
  );

  return (
    <div className="ref-landing-hero-visual" aria-label={t(locale, 'landing.hero.visualLabel')}>
      <div className="ref-landing-hero-stage">
        <div className="ref-landing-hero-stage-glow" aria-hidden />

        {FLOATING_AVATARS.map((avatar) => (
          <FloatingAvatarBubble
            key={avatar.id}
            avatar={avatar}
            locale={locale}
            reducedMotion={!!reducedMotion}
            active={activeRoleKey === avatar.roleKey}
            onHover={() => showRoleChip(avatar.roleKey)}
            onTap={() => onAvatarTap(avatar.roleKey)}
          />
        ))}
      </div>
    </div>
  );
}

function FloatingAvatarBubble({
  avatar,
  locale,
  reducedMotion,
  active,
  onHover,
  onTap,
}: {
  avatar: FloatingAvatar;
  locale: Locale;
  reducedMotion: boolean;
  active: boolean;
  onHover: () => void;
  onTap: () => void;
}) {
  return (
    <div
      className="ref-landing-hero-float-anchor"
      style={{
        left: avatar.left,
        top: avatar.top,
        zIndex: avatar.z,
        width: avatar.size,
        height: avatar.size,
      }}
    >
      <motion.button
        type="button"
        className="ref-landing-hero-float"
        tabIndex={-1}
        aria-hidden
        onClick={onTap}
        onMouseEnter={onHover}
        initial={false}
        animate={
          reducedMotion
            ? { y: 0, x: 0 }
            : {
                y: [18, -22, 18],
                x: [0, avatar.drift, 0],
              }
        }
        transition={
          reducedMotion
            ? { duration: 0 }
            : {
                duration: avatar.duration,
                delay: avatar.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
        whileHover={reducedMotion ? undefined : { scale: 1.12 }}
        whileTap={reducedMotion ? { scale: 1.04 } : { scale: 0.94 }}
      >
        <span className="ref-avatar ref-landing-hero-float-avatar">
          <MiniavsAvatar seed={avatar.seed} size={avatar.size - 6} alt="" />
        </span>

        <AnimatePresence>
          {active ? (
            <motion.span
              className="ref-landing-hero-role-chip"
              initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 4, scale: 0.95 }}
              transition={{ duration: reducedMotion ? 0 : 0.2 }}
            >
              {t(locale, avatar.roleKey)}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
