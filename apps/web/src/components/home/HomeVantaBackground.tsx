import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import * as ThreeNamespace from 'three';
import { useTheme, type ThemeMode } from '../../hooks/useTheme';

type VantaEffect = { destroy: () => void };

type DotsFactory = (opts: Record<string, unknown>) => VantaEffect;

/** Vite/CJS interop: three may expose constructors on the namespace or on `.default`. */
function resolveThree() {
  const mod = ThreeNamespace as unknown as {
    PerspectiveCamera?: unknown;
    default?: { PerspectiveCamera?: unknown };
  };
  if (typeof mod.PerspectiveCamera === 'function') return mod;
  if (mod.default && typeof mod.default.PerspectiveCamera === 'function') return mod.default;
  return mod;
}

async function loadDotsFactory(): Promise<DotsFactory> {
  const mod = (await import('vanta/dist/vanta.dots.min')) as Record<string, unknown>;

  const candidates = [
    mod,
    mod.default,
    (mod.default as { default?: unknown } | undefined)?.default,
    mod._vantaEffect,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'function') return candidate as DotsFactory;
  }

  throw new Error('VANTA.DOTS factory not found');
}

/** Showcase theme accents: CTA orange + purple on page background. */
const VANTA_COLORS: Record<
  ThemeMode,
  { color: number; color2: number; backgroundColor: number }
> = {
  dark: {
    color: 0xff7a3d,
    color2: 0x8a55f5,
    backgroundColor: 0x0b0811,
  },
  light: {
    color: 0xff7a3d,
    color2: 0x8a55f5,
    backgroundColor: 0xf5f2fa,
  },
};

/**
 * Fixed full-viewport VANTA.DOTS layer for Home.
 * Rendered outside page-transition transforms so `position: fixed` stays viewport-locked.
 */
export function HomeVantaBackground() {
  const hostRef = useRef<HTMLDivElement>(null);
  const effectRef = useRef<VantaEffect | null>(null);
  const { mode } = useTheme();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || !hostRef.current) {
      effectRef.current?.destroy();
      effectRef.current = null;
      return;
    }

    let cancelled = false;
    const host = hostRef.current;
    const colors = VANTA_COLORS[mode];

    void (async () => {
      try {
        const THREE = resolveThree();
        // Vanta falls back to window.THREE in some builds — keep both in sync.
        (window as unknown as { THREE: typeof THREE }).THREE = THREE;

        const DOTS = await loadDotsFactory();
        if (cancelled || !host) return;

        effectRef.current?.destroy();
        effectRef.current = DOTS({
          el: host,
          THREE,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200.0,
          minWidth: 200.0,
          scale: 1.0,
          scaleMobile: 1.0,
          color: colors.color,
          color2: colors.color2,
          backgroundColor: colors.backgroundColor,
          size: 3.7,
          spacing: 41.0,
          showLines: false,
        });
      } catch (error) {
        console.error('[VANTA] Init failed', error);
      }
    })();

    return () => {
      cancelled = true;
      effectRef.current?.destroy();
      effectRef.current = null;
    };
  }, [mode, reducedMotion]);

  return (
    <div
      ref={hostRef}
      className="app-home-vanta"
      data-testid="home-vanta"
      data-mode={mode}
      aria-hidden
    />
  );
}
