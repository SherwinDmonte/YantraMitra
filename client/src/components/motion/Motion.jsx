import {
  animate,
  domAnimation,
  LazyMotion,
  m,
  MotionConfig,
  useInView,
  useReducedMotion,
} from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

import { fadeUp } from './variants';

/**
 * Animation helpers (Framer Motion, D44). Only pages that animate import this file, so the
 * library is loaded with those pages and not with the app shell.
 *
 * Performance rules used throughout:
 * - LazyMotion + `m` components load only the DOM animation features (smaller bundle).
 * - Only transform and opacity are animated (no layout thrash).
 * - Looping animations pause while off-screen.
 * - reducedMotion="user": the system "reduce motion" setting turns motion off.
 */
export function MotionRoot({ children }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Fades and slides its children in the first time they scroll into view. */
export function Reveal({ as = 'div', delay = 0, className, children, ...rest }) {
  const Component = m[as];
  return (
    <Component
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '-60px' }}
      variants={{
        hidden: fadeUp.hidden,
        show: { ...fadeUp.show, transition: { ...fadeUp.show.transition, delay } },
      }}
      {...rest}
    >
      {children}
    </Component>
  );
}

/** Counts up to `value` when it first becomes visible. */
export function CountUp({ value, duration = 1.4, decimals = 0, suffix = '', className }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!inView || reduce) return undefined; // reduced motion shows the final value directly
    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(v),
    });
    return () => controls.stop();
  }, [inView, reduce, value, duration]);

  return (
    <span ref={ref} className={className}>
      {/* Screen readers get the final number, not the animation frames. */}
      <span aria-hidden="true">
        {(reduce ? value : shown).toFixed(decimals)}
        {suffix}
      </span>
      <span className="sr-only">
        {value.toFixed(decimals)}
        {suffix}
      </span>
    </span>
  );
}
