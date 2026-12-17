/**
 * Rubra VPS: Interactive SSH terminal. Sessions stay open while the user visits other pages.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as Screen } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { t } from './i18n';
import { Button, request, Spinner } from './ui';

const sessions = new Map();
const listeners = new Set();
let connected = new Set();

const subscribe = callback => { listeners.add(callback); return () => listeners.delete(callback); };

function change(session, values) {
  Object.assign(session, values);
  session.snapshot = { status: session.status, error: session.error };
  connected = new Set([...sessions.values()].filter(({ status }) => status === 'open').map(({ id }) => id));
  listeners.forEach(callback => callback());
}

// Machines with an open terminal.
export const useTerminals = () => useSyncExternalStore(subscribe, () => connected);

window.rubra.onTerminal(({ id, data, open, error, closed }) => {
  const session = sessions.get(id);
  if (!session) return;
  if (data) session.screen.write(Uint8Array.from(atob(data), character => character.charCodeAt(0)));
  if (open) change(session, { status: 'open', error: null });
  if (error) change(session, { error });
  if (closed) change(session, { status: 'closed' });
});

function connect(session) {
  change(session, { status: 'connecting', error: null });
  const { cols, rows } = session.screen;
  request('terminalOpen', { id: session.id, cols, rows }).catch(error => change(session, { status: 'closed', error: error.message }));
}

function create(id) {
  const screen = new Screen({
    fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace', fontSize: 14, lineHeight: 1.15, cursorBlink: true, scrollback: 5000,
    theme: { background: '#110d0f', foreground: '#f5eeee', cursor: '#f0cb70', cursorAccent: '#110d0f', selectionBackground: '#84143199',
      black: '#282124', red: '#ff8b7e', green: '#5fce9c', yellow: '#eab355', blue: '#7fa9ef', magenta: '#d79be0', cyan: '#6cc9cf', white: '#d9ccce',
      brightBlack: '#8b7b80', brightRed: '#ffaba1', brightGreen: '#8be0b8', brightYellow: '#f0cb70', brightBlue: '#a6c4f6', brightMagenta: '#e8bdee', brightCyan: '#98dfe3', brightWhite: '#ffffff' }
  });
  const session = { id, screen, fit: new FitAddon(), element: document.createElement('div') };
  screen.loadAddon(session.fit);
  screen.onData(data => { if (session.status === 'open') request('terminalSend', { id, data }).catch(() => {}); });
  screen.onResize(({ cols, rows }) => { if (session.status === 'open') request('terminalSend', { id, cols, rows }).catch(() => {}); });
  // Ctrl+C copies when there is a selection and interrupts the command otherwise. Ctrl+V is left to the browser, which pastes.
  screen.attachCustomKeyEventHandler(event => {
    const key = event.key.toLowerCase();
    if (event.type !== 'keydown' || !event.ctrlKey || event.altKey) return true;
    if (key === 'c' && (screen.hasSelection() || event.shiftKey)) {
      event.preventDefault();
      if (screen.hasSelection()) request('copy', screen.getSelection()).then(() => screen.clearSelection(), () => {});
      return false;
    }
    return key !== 'v';
  });
  sessions.set(id, session);
  return session;
}

export function closeTerminal(id) {
  const session = sessions.get(id);
  if (!session) return;
  request('terminalClose', id).catch(() => {});
  session.screen.dispose();
  sessions.delete(id);
  change(session, { status: 'closed' });
}

export function Terminal({ machine }) {
  const { id } = machine;
  const box = useRef(null);
  const state = useSyncExternalStore(subscribe, () => sessions.get(id)?.snapshot);

  useEffect(() => {
    const session = sessions.get(id) ?? create(id);
    const { screen, fit, element } = session;
    const container = box.current;
    container.append(element);
    if (!screen.element) screen.open(element);
    fit.fit();
    if (!session.status) connect(session);
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(container);
    screen.focus();
    return () => { observer.disconnect(); element.remove(); };
  }, [id]);

  function reconnect() {
    const session = sessions.get(id);
    session.screen.write('\r\n');
    connect(session);
    session.screen.focus();
  }

  return <section className="console" aria-label={t('Terminal')}>
    <div ref={box}/>
    {state?.status === 'connecting' && <p role="status"><Spinner/> {t('Conectando…')}</p>}
    {state?.status === 'closed' && <p role="status"><span>{state.error ? t(state.error) : t('Sessão encerrada.')}</span>
      <Button onClick={reconnect}>{t('Conectar de novo')}</Button></p>}
  </section>;
}
