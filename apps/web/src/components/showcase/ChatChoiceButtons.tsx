import { motion, useReducedMotion } from 'motion/react';
import { chatChoiceSkin, type ChatSkin } from '../3dtheme/clayChatSkin';

export type ChatChoice = {
  id: string;
  label: string;
  recommended?: boolean;
};

export function ChatChoiceButtons({
  choices,
  disabled,
  onSelect,
  skin = 'showcase',
  recommendedLabel,
}: {
  choices: ChatChoice[];
  disabled?: boolean;
  onSelect: (choice: ChatChoice) => void;
  skin?: ChatSkin;
  /** Localized “Recommended” badge text — never show internal ids. */
  recommendedLabel?: string;
}) {
  const c = chatChoiceSkin(skin);
  const reducedMotion = useReducedMotion();
  const isClay = skin === 'clay' && !reducedMotion;
  const stagger = isClay ? 0.09 : 0.06;

  return (
    <motion.div
      className={c.group}
      role="group"
      initial="hidden"
      animate="visible"
      exit={{ opacity: 0, y: -4, transition: { duration: 0.15 } }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: stagger, delayChildren: isClay ? 0.04 : 0 } },
      }}
    >
      {choices.map((choice) => (
        <motion.button
          key={choice.id}
          type="button"
          className={`${c.button}${choice.recommended ? ' ref-chat-choice-recommended' : ''}`}
          disabled={disabled}
          aria-pressed={choice.recommended ? true : undefined}
          onClick={() => onSelect(choice)}
          variants={{
            hidden: { opacity: 0, y: isClay ? 12 : 8, scale: isClay ? 0.9 : 0.96 },
            visible: {
              opacity: 1,
              y: 0,
              scale: 1,
              transition: isClay
                ? { type: 'spring', stiffness: 460, damping: 18 }
                : { type: 'spring', stiffness: 380, damping: 24 },
            },
          }}
          whileHover={
            disabled
              ? undefined
              : {
                  scale: isClay ? 1.08 : 1.05,
                  y: isClay ? -3 : -2,
                  opacity: 1,
                  transition: { type: 'spring', stiffness: isClay ? 480 : 420, damping: 20 },
                }
          }
          whileTap={disabled ? undefined : { scale: isClay ? 0.92 : 0.96 }}
          style={disabled ? { opacity: 0.55 } : undefined}
        >
          <span>{choice.label}</span>
          {choice.recommended && recommendedLabel ? (
            <span className="ref-chat-choice-badge">{recommendedLabel}</span>
          ) : null}
        </motion.button>
      ))}
    </motion.div>
  );
}
