/**
 * Rubra VPS: Vector mark and opening animation.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ease } from './ui';

const letter = 'M120 119H305A79 79 0 0 1 305 277H293L366 351L313 404H240L292 351L219 279H174V404H120Z' +
  'M174 174V226H305A22 22 0 0 0 327 204V196A22 22 0 0 0 305 174Z';

// The gold shape stays fixed; two thick mask strokes uncover it as if a pen were drawing.
export function Mark({ draw = false }) {
  const stroke = (delay, duration) => draw
    ? { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { delay, duration, ease: [.6, 0, .2, 1] } }
    : {};
  return <svg className="mark" viewBox="36 38 440 440" aria-hidden="true">
    <defs>
      <linearGradient id="mark-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff0a6"/><stop offset=".5" stopColor="#f0cb70"/><stop offset="1" stopColor="#dba645"/>
      </linearGradient>
      <linearGradient id="mark-tile" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#a30d31"/><stop offset=".5" stopColor="#4d0418"/><stop offset="1" stopColor="#7d0a27"/>
      </linearGradient>
      <mask id="mark-pen" maskUnits="userSpaceOnUse" x="36" y="38" width="440" height="440">
        <g fill="none" stroke="#fff" strokeWidth="66">
          <motion.path d="M147 406V146H305A53 53 0 0 1 305 252H172" {...stroke(.05, .62)}/>
          <motion.path d="M225 246L329 351L262 418" strokeWidth="72" {...stroke(.58, .3)}/>
        </g>
      </mask>
    </defs>
    <motion.rect x="38" y="40" width="436" height="436" rx="84" fill="url(#mark-tile)"
      style={{ transformOrigin: '256px 258px', transformBox: 'view-box' }}
      {...(draw ? { initial: { opacity: 0, scale: .72 }, animate: { opacity: 1, scale: 1 }, transition: { delay: .8, type: 'spring', stiffness: 260, damping: 19 } } : {})}/>
    <path d={letter} fill="url(#mark-gold)" fillRule="evenodd" mask="url(#mark-pen)"/>
  </svg>;
}

// One lockup for the opening and the sidebar: it is drawn in the center and then travels to its place.
// Sizes are in em, so changing the font size keeps the vector sharp on the way.
export function Lockup({ stage }) {
  const reduced = useReducedMotion();
  const home = stage === 'ready';
  const place = home
    ? { left: 20, top: 34, x: '0%', y: '-50%', fontSize: 30 }
    : { left: window.innerWidth / 2, top: window.innerHeight / 2, x: '-50%', y: '-50%', fontSize: 128 };
  if (stage === 'hidden') return null;
  return <motion.div className="lockup" initial={reduced ? { ...place, opacity: 0 } : false}
    animate={{ ...place, opacity: 1 }} transition={reduced ? { duration: 0, opacity: { duration: .25 } } : { duration: .72, ease: [.65, 0, .15, 1] }}>
    <Mark draw={!reduced}/>
    <motion.span className="wordmark" initial={reduced ? false : { width: 0 }} animate={{ width: 'auto' }}
      transition={{ delay: home ? 0 : 1.02, duration: home ? .3 : .5, ease }}>
      <span>Rubra <small>VPS</small></span>
    </motion.span>
  </motion.div>;
}

// Decides when the opening starts and ends, and draws what happens around the mark.
export function Opening({ stage, onStart, onFinish }) {
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let active = true;
    window.rubra.launchReady().then(() => active && onStart(), () => active && onFinish());
    return () => { active = false; };
  }, [onStart, onFinish]);

  useEffect(() => {
    if (stage !== 'intro') return;
    const timer = setTimeout(onFinish, reduced ? 500 : 1850);
    window.addEventListener('keydown', onFinish);
    window.addEventListener('pointerdown', onFinish);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onFinish);
      window.removeEventListener('pointerdown', onFinish);
    };
  }, [stage, reduced, onFinish]);

  if (leaving || reduced || stage === 'hidden') return null;
  return <motion.div className="opening" aria-hidden="true" animate={{ opacity: stage === 'ready' ? 0 : 1 }}
    transition={{ duration: .3 }} onAnimationComplete={() => stage === 'ready' && setLeaving(true)}>
    <motion.div className="opening-glow" initial={{ opacity: 0, scale: .5 }} animate={{ opacity: [0, .25, 1], scale: [.5, .7, 1] }}
      transition={{ duration: 1.5, times: [0, .5, 1], ease: 'easeOut' }}/>
    <motion.div className="opening-beam" initial={{ scaleX: 0, opacity: 0 }} animate={{ scaleX: [0, 1, 1], opacity: [0, 1, 0] }}
      transition={{ delay: .8, duration: .55, times: [0, .5, 1], ease: 'easeOut' }}/>
  </motion.div>;
}
