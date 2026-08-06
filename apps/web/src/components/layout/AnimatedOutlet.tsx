import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { isMyCrewsRoute, isTabSwitch, outletAnimationKey } from '../../lib/routes';

/**
 * Mobile page transition — enter-only micro-slide + subtle fade-in.
 *
 * Chosen over full-width slide (blank layout), sync stacking, and exit opacity
 * (user-rejected flash/double-fade). Old page unmounts instantly; only the
 * incoming page animates so `mode="wait"` never runs paired enter/exit motion.
 */
const EASE_OUT = [0, 0, 0.2, 1] as const;
const DURATION = 0.2;
const ENTER_X = 12;
const ENTER_OPACITY = 0.92;

export function AnimatedOutlet() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const isDesktop = useIsDesktop();
  const reducedMotion = useReducedMotion();
  const prevPathRef = useRef(location.pathname);

  const pathname = location.pathname;
  const prevPath = prevPathRef.current;

  useEffect(() => {
    prevPathRef.current = pathname;
  }, [pathname]);

  if (isDesktop) {
    return <Outlet />;
  }

  const isBack = navigationType === 'POP';
  const tabSwitch = isTabSwitch(prevPath, pathname);
  // My Crews pages/cards: no enter/slide motion (list ↔ detail stays instant).
  const myCrewsNav = isMyCrewsRoute(pathname) || isMyCrewsRoute(prevPath);
  const skipAnimation = reducedMotion || tabSwitch || myCrewsNav;

  const enterX = isBack ? -ENTER_X : ENTER_X;
  const transition = skipAnimation ? { duration: 0 } : { duration: DURATION, ease: EASE_OUT };
  const animationKey = outletAnimationKey(pathname, true);

  return (
    <div className="page-transition-clip">
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={animationKey}
          className="page-transition-panel"
          initial={skipAnimation ? false : { x: enterX, opacity: ENTER_OPACITY }}
          animate={{ x: 0, opacity: 1 }}
          exit={{}}
          transition={transition}
        >
          <Outlet />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
