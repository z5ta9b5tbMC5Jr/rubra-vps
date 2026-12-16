/**
 * Rubra VPS: Shared interface components.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, CircleCheck, Copy, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { msg, t } from './i18n';

export const ease = [.2, .8, .2, 1];
export const spring = { type: 'spring', stiffness: 420, damping: 36 };

export const accessLevels = [
  { value: 'none', label: msg('Sem acesso'), detail: msg('A máquina aparece só aqui no Rubra.') },
  { value: 'read', label: msg('Consultas'), long: msg('Somente consultas'), detail: msg('Ver disponibilidade, CPU, memória e disco.') },
  { value: 'ask', label: msg('Aprovar'), long: msg('Com a minha aprovação'), detail: msg('Cada comando ou envio espera você aprovar aqui no Rubra.') },
  { value: 'full', label: msg('Total'), long: msg('Acesso total'), detail: msg('Executar qualquer comando, enviar projetos e fazer deploy.') }
];

export async function request(method, input) {
  const result = await window.rubra[method](input);
  if (result.error) throw new Error(t(result.error));
  return result.value;
}

export function Spinner({ size = 15 }) {
  return <LoaderCircle className="spinner" size={size} aria-hidden="true"/>;
}

export function Button({ variant = 'secondary', className = '', ...props }) {
  return <button type="button" className={`button ${variant} ${className}`} {...props}/>;
}

export function IconButton({ label, className = '', ...props }) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...props}/>;
}

export function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <IconButton className={'copy' + (copied ? ' copied' : '')} label={copied ? t('Copiado') : label}
    onClick={() => request('copy', text).then(() => setCopied(true), () => {})}>
    {copied ? <Check size={14}/> : <Copy size={14}/>}
  </IconButton>;
}

// Native radios keep arrow keys and screen readers working.
export function AccessControl({ name, value, onChange, disabled }) {
  return <fieldset className="segmented" disabled={disabled}>
    <legend className="sr-only">{t('Permissão dos assistentes de IA')}</legend>
    {accessLevels.map(level => <label key={level.value} title={t(level.detail)}>
      <input type="radio" name={name} value={level.value} checked={value === level.value} onChange={() => onChange(level.value)}/>
      {value === level.value && <motion.i className={'segment ' + level.value} layoutId={'segment-' + name} transition={spring}/>}
      <span>{t(level.label)}</span>
    </label>)}
  </fieldset>;
}

export function Meter({ label, detail, ratio }) {
  const reduced = useReducedMotion();
  const value = Math.min(1, Math.max(0, ratio || 0));
  const tone = value >= .9 ? 'critical' : value >= .75 ? 'high' : '';
  return <div className="meter">
    <div className="meter-label"><span>{label}</span><b>{Math.round(value * 100)}%</b></div>
    <div className="track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <motion.i className={tone} initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: value }} transition={{ duration: .7, ease }}/>
    </div>
    <small>{detail}</small>
  </div>;
}

export function Toast({ toast, onClose }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => close.current(), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  return <div className="toasts"><AnimatePresence mode="wait">
    {toast && <motion.div key={toast.id} className={'toast' + (toast.error ? ' error' : '')} role={toast.error ? 'alert' : 'status'}
      initial={{ opacity: 0, y: 18, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={spring}>
      {toast.error ? <TriangleAlert size={17}/> : <CircleCheck size={17}/>}
      <span>{toast.message}</span>
      <IconButton label={t('Fechar aviso')} onClick={onClose}><X size={15}/></IconButton>
    </motion.div>}
  </AnimatePresence></div>;
}
