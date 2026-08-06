import { useState, type ReactNode } from 'react';
import { Eye, LoaderCircle, Send, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { ShowcaseBackButton } from './ShowcaseBackButton';
import { ShowcaseButtonGroup } from './ShowcaseButtonGroup';
import { ShowcaseDialog } from './ShowcaseDialog';
import { ShowcaseProgress } from './ShowcaseProgress';
import { ShowcaseSkeleton } from './ShowcaseSkeleton';
import { useShowcaseToast } from './ShowcaseToast';
import { ShowcaseTypography } from './ShowcaseTypography';

const hoverLift = {
  y: -6,
  scale: 1.015,
  transition: { type: 'spring' as const, stiffness: 380, damping: 24 },
};

const buttonHover = { scale: 1.06 };
const buttonTap = { scale: 0.95 };

function PrimitiveCard({
  title,
  wide,
  children,
}: {
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={`ref-primitive-card${wide ? ' ref-primitive-card-wide' : ''}`}
      whileHover={hoverLift}
    >
      <h3>{title}</h3>
      {children}
    </motion.div>
  );
}

export function MvpPrimitivesSection() {
  const { toast } = useShowcaseToast();
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="ref-primitives-top" aria-labelledby="mvp-primitives-title">
      <h2 className="ref-section-title" id="mvp-primitives-title">
        <span>MVP primitives</span>
      </h2>

      <div className="ref-primitives-grid">
        <PrimitiveCard title="Typography">
          <ShowcaseTypography />
        </PrimitiveCard>

        <PrimitiveCard title="Buttons">
          <ShowcaseButtonGroup>
            <motion.button
              className="ref-white-button ref-inline"
              type="button"
              whileHover={buttonHover}
              whileTap={buttonTap}
            >
              Primary
            </motion.button>
            <motion.button
              className="ref-secondary-button"
              type="button"
              whileHover={buttonHover}
              whileTap={buttonTap}
            >
              Secondary
            </motion.button>
          </ShowcaseButtonGroup>
          <ShowcaseButtonGroup tight>
            <span className="ref-play-button ref-play-button-done" aria-hidden><Eye /></span>
            <span className="ref-play-button ref-play-button-running" aria-hidden>
              <LoaderCircle className="ref-spinning-icon" />
            </span>
            <span className="ref-play-button ref-play-button-failed" aria-hidden><XCircle /></span>
          </ShowcaseButtonGroup>
          <ShowcaseButtonGroup>
            <motion.button className="ref-play-button" type="button" whileTap={{ scale: 0.9 }}>
              <Send aria-hidden />
            </motion.button>
            <motion.button
              className="ref-white-button ref-inline"
              type="button"
              whileHover={buttonHover}
              whileTap={buttonTap}
            >
              Confirm
            </motion.button>
          </ShowcaseButtonGroup>
        </PrimitiveCard>

        <PrimitiveCard title="Back button">
          <div className="ref-mock-subheader">
            <ShowcaseBackButton label="History" variant="gradient" />
          </div>
          <ShowcaseBackButton label="Back to crews" />
        </PrimitiveCard>

        <PrimitiveCard title="Progress">
          <div className="ref-progress-stack">
            <ShowcaseProgress value={68} label="Running · step 3 of 5" variant="running" />
            <ShowcaseProgress value={100} label="Done" variant="success" />
            <ShowcaseProgress label="Assembling crew…" indeterminate showValue={false} variant="running" />
          </div>
        </PrimitiveCard>

        <PrimitiveCard title="Dialog">
          <motion.button
            className="ref-white-button ref-inline"
            type="button"
            onClick={() => setDialogOpen(true)}
            whileHover={buttonHover}
            whileTap={buttonTap}
          >
            Open credits dialog
          </motion.button>
          <ShowcaseDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            title="Insufficient Credits"
            description="This run needs 1,500 Credits. Add value in Wallet to continue."
          >
            <div className="ref-dialog-actions">
              <button className="ref-dialog-ghost" type="button" onClick={() => setDialogOpen(false)}>
                Cancel
              </button>
              <motion.button
                className="ref-secondary-button"
                type="button"
                whileHover={buttonHover}
                whileTap={buttonTap}
                onClick={() => setDialogOpen(false)}
              >
                Go to Wallet
              </motion.button>
            </div>
          </ShowcaseDialog>
        </PrimitiveCard>

        <PrimitiveCard title="Skeleton">
          <div className="ref-skeleton-stack">
            <ShowcaseSkeleton className="h-4 w-3/4" />
            <ShowcaseSkeleton className="h-4 w-full" />
            <ShowcaseSkeleton className="h-20 w-full" />
          </div>
        </PrimitiveCard>

        <PrimitiveCard title="Toast">
          <ShowcaseButtonGroup>
            <motion.button
              className="ref-filter"
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => toast({ variant: 'success', title: 'Brief saved', message: 'AI is preparing the plan.' })}
            >
              Success
            </motion.button>
            <motion.button
              className="ref-filter"
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => toast({ variant: 'error', title: 'Run failed', message: 'Worker could not finish this step.' })}
            >
              Error
            </motion.button>
            <motion.button
              className="ref-filter"
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => toast({ variant: 'warning', title: 'Connection unstable', message: 'Retrying in the background.' })}
            >
              Warning
            </motion.button>
          </ShowcaseButtonGroup>
        </PrimitiveCard>
      </div>
    </div>
  );
}
