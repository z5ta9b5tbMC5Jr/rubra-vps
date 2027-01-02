/**
 * Rubra VPS: Runs one command on several machines at once.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ChevronRight, PackageOpen, Play, TriangleAlert } from 'lucide-react';
import { msg, t } from './i18n';
import { Button, CopyButton, IconButton, request, Spinner } from './ui';

// A few at a time, so a long list does not open dozens of SSH sessions together.
const PARALLEL = 4;
const UPGRADE = 'export DEBIAN_FRONTEND=noninteractive\napt-get update && apt-get -y upgrade';
const risky = /\brm\s+(-\w+\s+)*-\w*[rf]|\bmkfs|\bdd\s[^\n]*\bof=|\b(shutdown|reboot|poweroff|halt)\b|\bprune\b|\b(wipefs|shred|userdel|fdisk|parted)\b/i;

// Kept outside the page, so a run goes on and its results stay when the user leaves and comes back.
let state = { runs: [], command: '', sudo: true };
const listeners = new Set();
const store = {
  get: () => state,
  set(change) { state = { ...state, ...change }; listeners.forEach(listener => listener()); },
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
};
const patch = (id, values) => store.set({ runs: state.runs.map(run => run.id === id ? { ...run, ...values } : run) });

async function start(machines, command, sudo) {
  store.set({ runs: machines.map(({ id, name }) => ({ id, name, status: 'waiting' })) });
  const queue = [...machines];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let machine = queue.shift(); machine; machine = queue.shift()) {
      patch(machine.id, { status: 'running' });
      try {
        patch(machine.id, { status: 'done', result: await request('runCommand', { id: machine.id, command, sudo }) });
      } catch (failure) {
        patch(machine.id, { status: 'failed', error: failure.message });
      }
    }
  }));
}

const outcomes = { waiting: ['pending', msg('Na fila')], running: ['pending', msg('Executando…')], failed: ['down', msg('Falhou')] };

function outcome({ status, result }) {
  if (status !== 'done') return outcomes[status].map((value, index) => index ? t(value) : value);
  if (result.timed_out) return ['down', t('Tempo esgotado')];
  return result.exit_code === 0 ? ['up', t('Concluído')] : ['down', t('Terminou com erro {code}', { code: result.exit_code })];
}

function Result({ run }) {
  const [tone, label] = outcome(run);
  const output = run.result ? [run.result.stdout, run.result.stderr].filter(text => text?.trim()).join('\n') : '';
  return <li><details open={run.status === 'failed' || (run.status === 'done' && tone === 'down') || undefined}>
    <summary><ChevronRight size={14}/><span className={'state ' + tone}/><strong>{run.name}</strong>
      <span className={'row-state ' + tone}>{run.status === 'running' && <Spinner size={13}/>} {label}</span></summary>
    <div className="event-detail">
      {run.error && <p>{run.error}</p>}
      {output ? <><pre tabIndex={0}>{output}</pre><p><CopyButton text={output} label={t('Copiar saída')}/></p></>
        : run.status === 'done' && <p>{t('O comando não mostrou nada.')}</p>}
    </div>
  </details></li>;
}

export function Broadcast({ machines, onBack }) {
  const { runs, command, sudo } = useSyncExternalStore(store.subscribe, store.get);
  const ready = machines.filter(machine => machine.configured);
  const [chosen, setChosen] = useState(() => new Set(ready.map(machine => machine.id)));
  const [asking, setAsking] = useState(false);
  const busy = runs.some(run => ['waiting', 'running'].includes(run.status));
  const selected = ready.filter(machine => chosen.has(machine.id));
  const toggle = id => setChosen(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; });

  function run() {
    setAsking(false);
    start(selected, command, sudo);
  }

  const done = runs.filter(run => run.status === 'done' && run.result.exit_code === 0 && !run.result.timed_out).length;
  return <>
    <div className="page-header"><IconButton label={t('Voltar às máquinas')} onClick={onBack}><ArrowLeft size={18}/></IconButton>
      <div><h1>{t('Comando em várias máquinas')}</h1><p>{t('O mesmo comando roda em cada máquina escolhida, e o resultado de cada uma aparece abaixo.')}</p></div></div>
    <section className="broadcast">
      <fieldset disabled={busy}>
        <legend>{t('Máquinas')}</legend>
        <div className="broadcast-machines">{ready.map(machine => <label key={machine.id}>
          <input type="checkbox" checked={chosen.has(machine.id)} onChange={() => toggle(machine.id)}/> {machine.name}</label>)}</div>
        {ready.length > 1 && <button type="button" className="link" onClick={() => setChosen(chosen.size === ready.length ? new Set() : new Set(ready.map(machine => machine.id)))}>
          {chosen.size === ready.length ? t('Desmarcar todas') : t('Marcar todas')}</button>}
      </fieldset>
      <label className="broadcast-command">{t('Comando')}
        <textarea value={command} disabled={busy} spellCheck={false} rows={4} placeholder="uptime"
          onChange={event => { setAsking(false); store.set({ command: event.target.value }); }}/></label>
      <div className="broadcast-options">
        <label><input type="checkbox" checked={sudo} disabled={busy} onChange={event => store.set({ sudo: event.target.checked })}/> {t('Executar como root (sudo)')}</label>
        <Button disabled={busy} onClick={() => { setAsking(false); store.set({ command: UPGRADE, sudo: true }); }}><PackageOpen size={15}/> {t('Atualizar pacotes (apt)')}</Button>
      </div>
      <p className="broadcast-note">{t('Cada máquina tem até 10 minutos. Comandos que pedem confirmação precisam de -y, pois não há como responder.')}</p>
      {risky.test(command) && <p className="risk"><TriangleAlert size={16}/> {t('Este comando pode apagar dados ou derrubar a máquina.')}</p>}
      <footer>{asking ? <>
        <span>{t('Executar em {count} máquina(s)?', { count: selected.length })}</span>
        <Button onClick={() => setAsking(false)}>{t('Cancelar')}</Button>
        <Button variant="primary" autoFocus onClick={run}><Play size={15}/> {t('Executar')}</Button></>
        : <Button variant="primary" disabled={busy || !command.trim() || !selected.length} onClick={() => setAsking(true)}>
          {busy ? <Spinner/> : <Play size={15}/>} {busy ? t('Executando…') : t('Executar em {count} máquina(s)', { count: selected.length })}</Button>}
      </footer>
    </section>
    {runs.length > 0 && <section className="day broadcast-results"><h2>{busy ? t('Resultados') : t('{done} de {count} concluídas', { done, count: runs.length })}</h2>
      <ul>{runs.map(run => <Result key={run.id} run={run}/>)}</ul></section>}
  </>;
}
