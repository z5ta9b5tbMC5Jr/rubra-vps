/**
 * Rubra VPS: Approval requests and the history of what the assistants did.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, History as HistoryIcon, TriangleAlert, Undo2 } from 'lucide-react';
import { locale, msg, t } from './i18n';
import { Button, ease, Spinner } from './ui';

const clients = [[/^claude-code/, 'Claude Code'], [/^claude-ai/, 'Claude Desktop'], [/^codex/, 'Codex'], [/^cursor/, 'Cursor'],
  [/^gemini/, 'Gemini CLI'], [/^Visual Studio Code/, 'VS Code'], [/copilot/, 'GitHub Copilot']];
const outcomes = {
  pending: ['pending', msg('Aguardando você')],
  approved: ['pending', msg('Aprovado, aguardando o assistente')],
  running: ['pending', msg('Em execução')],
  denied: ['down', msg('Recusado')],
  expired: ['pending', msg('Expirou sem resposta')],
  failed: ['down', msg('Falhou')]
};
const risky = /\brm\s+(-\w+\s+)*-\w*[rf]|\bmkfs|\bdd\s[^\n]*\bof=|\b(drop|truncate)\s+(table|database|schema)|\b(shutdown|reboot|poweroff|halt)\b|\bprune\b|\bdown\s[^\n]*(-v|--volumes)\b|\bfind\b[^\n]*-delete|\b(wipefs|shred|userdel|fdisk|parted)\b/i;

// Commands the user ran from the app on several machines are recorded as Rubra's.
export const clientName = event => event.client === 'Rubra' ? t('você, pelo Rubra') : clients.find(([pattern]) => pattern.test(event.client))?.[1] ?? event.client;

// Characters that could make a command look different from what will run are shown as codes.
function exact(text) {
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
    character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function describe({ tool, arguments: details }) {
  if (tool === 'editar_arquivo') return exact(`${details.caminho}\n\n${details.conteudo}`);
  return exact(tool === 'enviar_arquivos' ? `${details.origem} → ${details.destino}` : details.comando);
}

export function requestTitle(event) {
  const values = { client: clientName(event), machine: event.machine };
  if (event.tool === 'editar_arquivo') return t('{client} quer alterar um arquivo em {machine}', values);
  return event.tool === 'enviar_arquivos' ? t('{client} quer enviar arquivos para {machine}', values)
    : t('{client} quer executar um comando em {machine}', values);
}

function Request({ event, waiting, onDecide }) {
  const [busy, setBusy] = useState(true);
  const text = describe(event);
  const lines = text.split('\n').length;

  // A request can appear under the pointer, so the first instant ignores clicks.
  useEffect(() => {
    const timer = setTimeout(() => setBusy(false), 800);
    return () => clearTimeout(timer);
  }, []);

  async function answer(approve, minutes) {
    setBusy(true);
    await onDecide(event, approve, minutes);
    setBusy(false);
  }

  return <motion.section className="request" role="alertdialog" aria-labelledby="request-title" aria-describedby="request-text"
    initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, transition: { duration: .15 } }} transition={{ duration: .3, ease }}>
    <header><h2 id="request-title">{requestTitle(event)}</h2>
      {waiting > 1 && <small>{t('{count} pedidos na fila', { count: waiting })}</small>}</header>
    <pre id="request-text" tabIndex={0}>{text}</pre>
    {(event.arguments.sudo || lines > 8) && <p>{[event.arguments.sudo && t('Executa como root.'), lines > 8 && t('{count} linhas. Role para ler tudo.', { count: lines })].filter(Boolean).join(' ')}</p>}
    {event.tool === 'enviar_arquivos' && <p>{t('Arquivos de mesmo nome na VPS serão substituídos.')}</p>}
    {event.tool === 'editar_arquivo' && <p>{t('O arquivo recebe o conteúdo acima. O Rubra guarda a versão anterior, e você pode desfazer pelo histórico.')}</p>}
    {event.tool === 'executar_comando' && risky.test(text) && <p className="risk"><TriangleAlert size={16}/> {t('Este comando pode apagar dados ou derrubar a máquina.')}</p>}
    <footer>
      <Button disabled={busy} onClick={() => answer(false)}>{t('Recusar')}</Button>
      <span/>
      <Button disabled={busy} title={t('Aprova este pedido e os próximos desta máquina por 15 minutos.')} onClick={() => answer(true, 15)}>{t('Aprovar por 15 min')}</Button>
      <Button variant="primary" disabled={busy} onClick={() => answer(true)}>{t('Aprovar')}</Button>
    </footer>
  </motion.section>;
}

export function Requests({ events, onDecide }) {
  const pending = events.filter(event => event.status === 'pending').reverse();
  return <div className="requests"><AnimatePresence mode="wait">
    {pending[0] && <Request key={pending[0].id} event={pending[0]} waiting={pending.length} onDecide={onDecide}/>}
  </AnimatePresence></div>;
}

function outcome(event) {
  if (event.status !== 'done') return outcomes[event.status].map((value, index) => index ? t(value) : value);
  if (event.timedOut) return ['down', t('Tempo esgotado')];
  if (event.undoneAt) return ['pending', t('Desfeito')];
  if (event.exitCode === 0) return ['up', t('Concluído')];
  return ['down', event.exitCode == null ? t('Interrompido') : t('Terminou com erro {code}', { code: event.exitCode })];
}

function Undo({ event, onUndo }) {
  const [step, setStep] = useState('idle');
  if (step === 'asking') {
    return <p className="undo">{t('Voltar {path} para a versão anterior à alteração?', { path: event.arguments.caminho })}
      <Button onClick={() => setStep('idle')}>{t('Cancelar')}</Button>
      <Button variant="primary" onClick={async () => { setStep('busy'); await onUndo(event); setStep('idle'); }}>{t('Desfazer')}</Button></p>;
  }
  return <p className="undo"><Button disabled={step === 'busy'} onClick={() => setStep('asking')}>
    {step === 'busy' ? <Spinner/> : <Undo2 size={15}/>} {t('Desfazer alteração')}</Button></p>;
}

function Entry({ event, onUndo }) {
  const [tone, label] = outcome(event);
  const text = describe(event);
  const time = new Date(event.createdAt * 1000);
  return <li><details>
    <summary><ChevronRight size={14}/><span className={'state ' + tone}/>
      <code>{text.split('\n')[0]}</code>
      <small>{event.machine}</small><small><time dateTime={time.toISOString()}>{time.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</time></small></summary>
    <div className="event-detail"><pre tabIndex={0}>{text}</pre>
      <p><strong className={tone}>{label}</strong> · {t('Pedido por {client}', { client: clientName(event) })}{event.arguments.sudo && ` · ${t('como root')}`}</p>
      {event.error && <p>{t(event.error)}</p>}
      {event.undoable && !event.undoneAt && event.status === 'done' && <Undo event={event} onUndo={onUndo}/>}</div>
  </details></li>;
}

export function History({ events, onUndo }) {
  const [machine, setMachine] = useState('');
  if (!events) return <div className="page-state" role="status"><Spinner size={22}/> {t('Abrindo o histórico…')}</div>;
  if (!events.length) {
    return <div className="page-state blank"><HistoryIcon size={26}/><h2>{t('Nada por aqui ainda')}</h2>
      <p>{t('Cada comando, arquivo alterado e envio pedido por um assistente aparece aqui.')}</p></div>;
  }
  const names = new Map(events.map(event => [event.machineId, event.machine]));
  const chosen = names.has(machine) ? machine : '';
  const days = new Map();
  for (const event of events) {
    if (chosen && event.machineId !== chosen) continue;
    const day = new Date(event.createdAt * 1000).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(day, [...days.get(day) ?? [], event]);
  }
  return <>
    {names.size > 1 && <label className="filter">{t('Máquina')}
      <select value={chosen} onChange={event => setMachine(event.target.value)}>
        <option value="">{t('Todas')}</option>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
    {[...days].map(([day, entries]) => <section className="day" key={day}><h2>{day}</h2>
      <ul>{entries.map(event => <Entry key={event.id} event={event} onUndo={onUndo}/>)}</ul></section>)}
  </>;
}
