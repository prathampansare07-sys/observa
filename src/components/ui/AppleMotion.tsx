import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';

export const APPLE_SPRING = {
  type: 'spring' as const,
  stiffness: 410,
  damping: 32,
  mass: 0.78,
};

export const RUBBER_SPRING = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 22,
  mass: 0.85,
};

/**
 * Scroll-linked Apple Intelligence rainbow progress bar pinned along topbar bottom rim.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      style={{
        scaleX,
        transformOrigin: '0% 50%',
        background:
          'linear-gradient(90deg, var(--obs-accent-1), var(--obs-accent-2), var(--obs-accent-3), var(--obs-accent-4))',
      }}
      className="pointer-events-none h-[2.5px] w-full rounded-full opacity-90"
      aria-hidden="true"
    />
  );
}

/**
 * Apple-style scroll-triggered reveal with subtle rise + optical blur-to-sharp entrance.
 */
export function ScrollReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 22, scale: 0.985, filter: 'blur(4px)' }}
      whileInView={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.48, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth Apple-style spring count-up display for numeric KPIs.
 */
export function AnimatedNumber({ value }: { value: string | number }) {
  const isNumeric = typeof value === 'number' && Number.isFinite(value);
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 120, damping: 24, mass: 0.9 });
  const [display, setDisplay] = useState<string>(isNumeric ? '0' : String(value));

  useEffect(() => {
    if (!isNumeric) {
      setDisplay(String(value));
      return;
    }
    mv.set(value);
  }, [value, isNumeric, mv]);

  useEffect(() => {
    if (!isNumeric) return;
    const unsub = spring.on('change', (latest) => {
      if (Number.isInteger(value)) {
        setDisplay(Math.round(latest).toLocaleString());
      } else {
        setDisplay(latest.toFixed(1));
      }
    });
    return () => unsub();
  }, [isNumeric, spring, value]);

  return <>{isNumeric ? display : value}</>;
}

/**
 * Soft colorful Apple-style ambient aurora orbs drifting with scroll-linked parallax.
 */
export function AmbientAurora() {
  const { scrollY } = useScroll();
  const ySlow = useTransform(scrollY, [0, 1200], [0, -110]);
  const yReverse = useTransform(scrollY, [0, 1200], [0, 95]);

  return (
    <div
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      aria-hidden="true"
    >
      <motion.div
        style={{ y: ySlow, backgroundColor: 'var(--obs-glow-1)' }}
        className="aurora-orb-a absolute -left-24 -top-24 h-[540px] w-[540px] rounded-full opacity-95 blur-[110px]"
      />
      <motion.div
        style={{ y: yReverse, backgroundColor: 'var(--obs-glow-2)' }}
        className="aurora-orb-b absolute -right-24 top-8 h-[520px] w-[520px] rounded-full opacity-95 blur-[120px]"
      />
      <motion.div
        style={{ y: ySlow, backgroundColor: 'var(--obs-glow-3)' }}
        className="aurora-orb-a absolute bottom-[-160px] left-[28%] h-[480px] w-[480px] rounded-full opacity-95 blur-[120px]"
      />
      <motion.div
        style={{ y: yReverse, backgroundColor: 'var(--obs-glow-4)' }}
        className="aurora-orb-b absolute bottom-8 right-[14%] h-[400px] w-[400px] rounded-full opacity-95 blur-[110px]"
      />
    </div>
  );
}

/**
 * Smooth Apple-style spring cursor lens + click halo (pointer devices only).
 */
export function AppleCursor() {
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [enabled, setEnabled] = useState(false);

  const mouseX = useMotionValue(-100);
  const mouseY = useMotionValue(-100);
  const x = useSpring(mouseX, { stiffness: 500, damping: 36, mass: 0.45 });
  const y = useSpring(mouseY, { stiffness: 500, damping: 36, mass: 0.45 });

  const trailX = useSpring(mouseX, { stiffness: 160, damping: 24, mass: 0.9 });
  const trailY = useSpring(mouseY, { stiffness: 160, damping: 24, mass: 0.9 });

  useEffect(() => {
    const media = window.matchMedia('(pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!media.matches || reduced.matches) return;
    setEnabled(true);

    const onMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
      setVisible(true);
      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('button, a, input, select, textarea, [role="button"], tr.cursor-pointer')
      );
      setHovered(interactive);
    };
    const onDown = () => setPressed(true);
    const onUp = () => setPressed(false);
    const onLeave = () => setVisible(false);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, [mouseX, mouseY]);

  if (!enabled) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[120]" aria-hidden="true">
      {/* Soft colorful ambient light aura trailing cursor */}
      <motion.div
        style={{ x: trailX, y: trailY, translateX: '-50%', translateY: '-50%' }}
        animate={{
          opacity: visible ? 0.55 : 0,
          scale: pressed ? 0.85 : hovered ? 1.35 : 1,
        }}
        transition={APPLE_SPRING}
        className="h-28 w-28 rounded-full bg-[radial-gradient(circle,rgba(0,113,227,0.18)_0%,rgba(124,92,250,0.12)_45%,transparent_75%)] blur-xl"
      />
      {/* Crisp Apple-style specular glass ring */}
      <motion.div
        style={{ x, y, translateX: '-50%', translateY: '-50%' }}
        animate={{
          opacity: visible ? 1 : 0,
          scale: pressed ? 0.72 : hovered ? 1.45 : 1,
          borderColor: hovered ? 'rgba(0, 113, 227, 0.45)' : 'rgba(29, 29, 31, 0.22)',
          backgroundColor: hovered ? 'rgba(0, 113, 227, 0.08)' : 'rgba(255, 255, 255, 0.14)',
        }}
        transition={APPLE_SPRING}
        className="fixed left-0 top-0 h-7 w-7 rounded-full border backdrop-blur-[2px]"
      />
    </div>
  );
}

/**
 * Global liquid tap ripple burst on every click/tap for crisp tactile device-like feedback.
 */
interface RipplePoint {
  id: number;
  x: number;
  y: number;
}

export function TapRippleLayer() {
  const [ripples, setRipples] = useState<RipplePoint[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    const onPointerDown = (e: PointerEvent) => {
      const id = Date.now() + Math.random();
      setRipples((prev) => [...prev.slice(-4), { id, x: e.clientX, y: e.clientY }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 520);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[119] overflow-hidden" aria-hidden="true">
      <AnimatePresence>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0.42, scale: 0.2 }}
            animate={{ opacity: 0, scale: 2.3 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            style={{ left: r.x, top: r.y, translateX: '-50%', translateY: '-50%' }}
            className="fixed h-12 w-12 rounded-full border border-[#0071E3]/35 bg-gradient-to-br from-[#0071E3]/15 via-[#7C5CFA]/12 to-[#E64980]/10"
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

/**
 * Apple-style clip-path mask reveal for headings, hero copy, and staged sections.
 */
export function MaskReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, clipPath: 'inset(0% 0% 100% 0%)' }}
      animate={{ opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0%)' }}
      transition={{ duration: 0.44, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Crossfades icons with smooth optical blur + spring scaling.
 */
export function BlurIconSwap({
  activeKey,
  children,
  className = '',
}: {
  activeKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={activeKey}
          initial={{ opacity: 0, scale: 0.72, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.72, filter: 'blur(4px)' }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex items-center justify-center"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Sleek indeterminate specular shimmer bar for top-of-window or inline loading states.
 */
export function IndeterminateBar({
  active,
  className = '',
}: {
  active: boolean;
  className?: string;
}) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0, scaleY: 0.4 }}
          animate={{ opacity: 1, scaleY: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className={`indeterminate-bar h-[2.5px] w-full rounded-full ${className}`}
          role="progressbar"
          aria-label="Loading"
        />
      )}
    </AnimatePresence>
  );
}

/**
 * Loading-pulse-to-confirm interactive button with rubber-band spring press feedback.
 */
export function PulseConfirmButton({
  onClick,
  state = 'idle',
  idleLabel,
  loadingLabel = 'Working...',
  confirmedLabel = 'Done',
  icon,
  variant = 'primary',
  className = '',
  type = 'button',
  disabled = false,
}: {
  onClick?: () => void;
  state?: 'idle' | 'loading' | 'confirmed';
  idleLabel: string;
  loadingLabel?: string;
  confirmedLabel?: string;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary';
  className?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  const baseStyle =
    variant === 'primary'
      ? state === 'confirmed'
        ? 'liquid-btn btn-solid-primary bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25 border border-white/30'
        : 'liquid-btn liquid-btn-primary btn-solid-primary text-white'
      : state === 'confirmed'
        ? 'liquid-btn bg-emerald-50/90 text-emerald-700 border border-emerald-200'
        : 'liquid-btn liquid-btn-secondary text-[#1D1D1F]';

  return (
    <motion.button
      type={type}
      disabled={disabled || state === 'loading'}
      onClick={onClick}
      whileHover={{ scale: disabled ? 1 : 1.02 }}
      whileTap={{ scale: disabled ? 1 : 0.94 }}
      transition={RUBBER_SPRING}
      className={`relative inline-flex min-h-[40px] items-center justify-center gap-2 overflow-hidden whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold backdrop-blur-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/45 disabled:opacity-55 ${baseStyle} ${className}`}
    >
      {state === 'loading' && (
        <span className="indeterminate-bar absolute inset-x-0 bottom-0 h-[2px]" />
      )}
      <BlurIconSwap activeKey={state}>
        {state === 'loading' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : state === 'confirmed' ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          icon
        )}
      </BlurIconSwap>
      <span>
        {state === 'loading'
          ? loadingLabel
          : state === 'confirmed'
            ? confirmedLabel
            : idleLabel}
      </span>
    </motion.button>
  );
}

/**
 * Elastic rubber-band overscroll wrapper for scrollable navigation and panels.
 */
export function RubberBandScroll({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const rawY = useMotionValue(0);
  const y = useSpring(rawY, { stiffness: 320, damping: 24, mass: 0.7 });
  const resetTimer = useRef<number | null>(null);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const atTop = el.scrollTop <= 0 && e.deltaY < 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
    if (atTop || atBottom) {
      const clamped = Math.max(-22, Math.min(22, -e.deltaY * 0.22));
      rawY.set(clamped);
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        rawY.set(0);
      }, 95);
    }
  };

  return (
    <div
      ref={ref}
      onWheel={handleWheel}
      className={`rubber-scroll overflow-y-auto ${className}`}
    >
      <motion.div style={{ y }}>{children}</motion.div>
    </div>
  );
}
