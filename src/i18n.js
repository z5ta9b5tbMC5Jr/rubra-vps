/**
 * Rubra VPS: Interface language. Portuguese texts are the keys of the English dictionary.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import en from './en.json';

const saved = localStorage.getItem('rubra-language');
let current = ['pt', 'en'].includes(saved) ? saved : navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en';

export const language = () => current;
export const locale = () => current === 'pt' ? 'pt-BR' : 'en-US';

export function setLanguage(value) {
  current = value;
  localStorage.setItem('rubra-language', value);
}

// Marks a text that is translated later, when it is shown.
export const msg = text => text;

export function t(text, values = {}) {
  const translated = current === 'en' ? en[text] ?? text : text;
  return translated.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}
