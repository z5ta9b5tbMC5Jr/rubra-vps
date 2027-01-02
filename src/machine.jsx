/**
 * Rubra VPS: Machine page: containers, services, sites, ports, logs and terminal.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ExternalLink, Lock, Pencil, Play, RotateCw, ScrollText, SquareTerminal } from 'lucide-react';
import { locale, msg, t } from './i18n';
import { Alerts, Health, machineState } from './machines';
import { Files } from './files';
import { Security } from './security';
import { Terminal, useTerminals } from './terminal';
import { Button, CopyButton, IconButton, request, Spinner, spring } from './ui';

const tabs = [['containers', msg('Contêineres')], ['services', msg('Serviços')], ['pm2', msg('PM2')], ['sites', msg('Sites')], ['ports', msg('Portas')],
  ['files', msg('Arquivos')], ['security', msg('Segurança')]];
const LOG_LIMIT = 400000;

const containerStates = {
  running: ['up', msg('Rodando')], restarting: ['warn', msg('Reiniciando')], paused: ['warn', msg('Pausado')],
  exited: ['pending', msg('Parado')], created: ['pending', msg('Nunca iniciado')], dead: ['down', msg('Com falha')]
};
const pm2States = {
  online: ['up', msg('Rodando')], launching: ['warn', msg('Iniciando')], stopping: ['warn', msg('Parando')],
  stopped: ['pending', msg('Parado')], errored: ['down', msg('Com falha')]
};
const serviceStates = {
  active: ['up', msg('Rodando')], failed: ['down', msg('Com falha')], activating: ['warn', msg('Iniciando')], deactivating: ['warn', msg('Parando')],
  reloading: ['warn', msg('Recarregando')], inactive: ['pending', msg('Parado')]
};

function containerState({ state, status }) {
  if (status.includes('(unhealthy)')) return ['down', t('Com problema')];
  // Docker only gives the time in English, such as "Up 4 days" or "Exited (1) About an hour ago".
  const [, count, unit] = status.match(/(\d+|an?) (second|minute|hour|day|week|month|year)s?\b/) ?? [];
  const time = unit && new Intl.NumberFormat(locale(), { style: 'unit', unit, unitDisplay: 'long' }).format(Number(count) || 1);
  const [tone, label] = containerStates[state] ?? ['pending', state];
  const failed = state === 'exited' && !/^Exited \((0|137|143)\)/.test(status);
  const text = time && state === 'running' ? t('Rodando há {time}', { time }) : time && state === 'exited' ? t('Parado há {time}', { time }) : t(label);
  return [failed ? 'down' : tone, text];
}

function Row({ tone, title, detail, state, children }) {
  return <li>{tone && <span className={'state ' + tone}/>}<div className="row-title"><strong title={title}>{title}</strong>{detail && <small title={detail}>{detail}</small>}</div>
    {state && <span className={'row-state ' + (tone ?? '')}>{state}</span>}<div className="row-actions">{children}</div></li>;
}

function Actions({ kind, name, label = name, running, protected: locked, busy, onLogs, onRestart }) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return <><Button autoFocus onClick={() => setAsking(false)}>{t('Cancelar')}</Button>
      <Button variant="primary" onClick={() => { setAsking(false); onRestart(kind, name, running, label); }}>{running ? t('Reiniciar') : t('Iniciar')}</Button></>;
  }
  return <><IconButton label={t('Ver logs de {name}', { name: label })} onClick={() => onLogs(kind, name, label)}><ScrollText size={16}/></IconButton>
    {!locked && <IconButton disabled={!!busy} label={running ? t('Reiniciar {name}', { name: label }) : t('Iniciar {name}', { name: label })} onClick={() => setAsking(true)}>
      {busy === name ? <Spinner/> : running ? <RotateCw size={16}/> : <Play size={16}/>}</IconButton>}</>;
}

function Blank({ children }) {
  return <p className="rows-empty">{children}</p>;
}

function Containers({ items, ...actions }) {
  if (!items.length) return <Blank>{t('Nenhum contêiner Docker nesta máquina.')}</Blank>;
  const projects = Map.groupBy(items, item => item.project);
  return [...projects].map(([project, containers]) => <section className="rows" key={project}>
    {(projects.size > 1 || project) && <h2>{project || t('Outros')}</h2>}
    <ul>{containers.map(container => {
      const [tone, state] = containerState(container);
      const published = container.ports.map(({ port }) => port).join(', ');
      return <Row key={container.id} tone={tone} title={container.name} state={state}
        detail={published ? t('{image}, porta {ports}', { image: container.image, ports: published }) : container.image}>
        <Actions kind="container" name={container.name} running={['running', 'restarting', 'paused'].includes(container.state)} {...actions}/></Row>;
    })}</ul>
  </section>);
}

function Services({ items, ...actions }) {
  const [all, setAll] = useState(false);
  if (!items.length) return <Blank>{t('Esta máquina não informa serviços do systemd.')}</Blank>;
  const order = ['failed', 'activating', 'active'];
  const rank = ({ state }) => order.includes(state) ? order.indexOf(state) : order.length;
  // A system service that failed is worth showing.
  const shown = items.filter(item => all || !item.system || item.state === 'failed').toSorted((a, b) => rank(a) - rank(b));
  const hidden = items.length - items.filter(item => !item.system || item.state === 'failed').length;
  return <section className="rows">
    <ul>{shown.map(service => {
      const [tone, state] = serviceStates[service.state] ?? ['pending', service.state];
      const finished = service.state === 'active' && service.detail === 'exited';
      const name = service.name.replace(/\.service$/, '');
      return <Row key={service.name} tone={tone} title={name} detail={service.description} state={finished ? t('Concluído') : t(state)}>
        <Actions kind="service" name={service.name} running={service.state === 'active'} protected={service.system} {...actions}/></Row>;
    })}</ul>
    {hidden > 0 && <button type="button" className="link" onClick={() => setAll(!all)}>
      {all ? t('Ocultar serviços do sistema') : t('Mostrar {count} serviços do sistema', { count: hidden })}</button>}
  </section>;
}

function Pm2({ items, ...actions }) {
  const users = new Set(items.map(app => app.user)).size > 1;
  return <section className="rows"><ul>{items.map(app => {
    const [tone, state] = pm2States[app.state] ?? ['pending', app.state];
    const details = [app.instances > 1 && t('{count} instâncias', { count: app.instances }),
      app.memory > 0 && `${Math.round(app.memory / 1048576)} MB`,
      app.restarts > 0 && t('{count} reinícios', { count: app.restarts }), users && t('usuário {user}', { user: app.user })].filter(Boolean).join(' · ');
    return <Row key={app.id} tone={tone} title={app.name} detail={details} state={t(state)}>
      <Actions kind="pm2" name={app.id} label={app.name} running={['online', 'launching'].includes(app.state)} {...actions}/></Row>;
  })}</ul></section>;
}

function Sites({ items, onLogs, notify }) {
  if (!items.length) return <Blank>{t('Nenhum site encontrado no Nginx, Apache, Caddy ou Traefik.')}</Blank>;
  return <section className="rows"><ul>{items.map(({ host, tls, server, target, container }) => {
    const destination = container || target?.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return <Row key={host} title={host} detail={destination ? t('{server} para {target}', { server, target: destination }) : server}
      state={tls ? <span className="tls"><Lock size={13}/> HTTPS</span> : t('Sem HTTPS')}>
      {container && <IconButton label={t('Ver logs de {name}', { name: container })} onClick={() => onLogs('container', container)}><ScrollText size={16}/></IconButton>}
      {!host.startsWith('*') && <IconButton label={t('Abrir {name} no navegador', { name: host })}
        onClick={() => request('visit', { hostname: host, secure: tls }).catch(error => notify(error.message, true))}><ExternalLink size={16}/></IconButton>}
    </Row>;
  })}</ul></section>;
}

function Ports({ items }) {
  if (!items.length) return <Blank>{t('Esta máquina não informa as portas abertas.')}</Blank>;
  return [[true, msg('Abertas para a rede'), msg('Aceitam conexões de fora, a menos que um firewall bloqueie.')],
    [false, msg('Só na própria máquina'), msg('Não podem ser acessadas de fora.')]].map(([open, title, hint]) => {
    const ports = items.filter(item => item.public === open);
    return ports.length > 0 && <section className="rows" key={title}><h2>{t(title)}</h2><p>{t(hint)}</p>
      <ul className="ports">{ports.map(({ protocol, port, owner }) => <li key={protocol + port}><code>{port}</code><span title={owner}>{owner || t('Desconhecido')}</span>
        {protocol === 'udp' && <small>UDP</small>}</li>)}</ul></section>;
  });
}

// Removes colors and other terminal codes.
const plain = text => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x00-\x08\x0b-\x1a\x1c-\x1f]/g, '');

function Logs({ machine, target, onClose }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const box = useRef(null);
  const following = useRef(true);

  useEffect(() => {
    const stop = window.rubra.onLogs(message => {
      if (message.id !== machine.id || message.kind !== target.kind || message.name !== target.name) {
        // Failures before the log opens only carry the machine.
        if (message.id !== machine.id || message.name) return;
      }
      setError(message.error ?? null);
      if (message.started) { setText(''); setStatus('ready'); }
      if (message.text) setText(current => (current + plain(message.text)).slice(-LOG_LIMIT));
    });
    request('logs', { id: machine.id, kind: target.kind, name: target.name }).catch(failure => setError(failure.message));
    return () => { stop(); request('logs', null).catch(() => {}); };
  }, [machine.id, target]);
  useLayoutEffect(() => { if (following.current) box.current.scrollTop = box.current.scrollHeight; }, [text]);
  useEffect(() => {
    const escape = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  return <section className="logs" aria-label={t('Logs de {name}', { name: target.label ?? target.name })}>
    <header><IconButton autoFocus label={t('Fechar logs')} onClick={onClose}><ArrowLeft size={17}/></IconButton><h2>{t('Logs de {name}', { name: target.label ?? target.name })}</h2>
      {text && <CopyButton text={text} label={t('Copiar logs')}/>}</header>
    {error && <p role="alert">{t(error)}</p>}
    <pre ref={box} tabIndex={0} onScroll={({ currentTarget: area }) => { following.current = area.scrollHeight - area.scrollTop - area.clientHeight < 40; }}>
      {text || (!error && (status === 'loading' ? t('Abrindo os logs…') : t('Aguardando registros…')))}</pre>
  </section>;
}

export function MachinePage({ machine, health, alerts, tab, onTab, onBack, onEdit, onReconnect, notify }) {
  const [overview, setOverview] = useState({});
  const [logs, setLogs] = useState(null);
  const [busy, setBusy] = useState(null);
  const terminals = useTerminals();
  const { data, error } = overview;
  const [tone, state] = machineState(machine, health);
  const address = `${machine.user}@${machine.host}${machine.port === 22 ? '' : ':' + machine.port}`;

  useEffect(() => {
    const stop = window.rubra.onOverview(({ id, ...values }) => {
      // Keeps the last values on screen when the connection drops.
      if (id === machine.id) setOverview(current => ({ ...current, error: null, ...values }));
    });
    return () => { stop(); request('overview', null).catch(() => {}); };
  }, [machine.id]);
  // The address may change while the page is open.
  useEffect(() => {
    request('overview', machine.id).catch(failure => setOverview({ error: failure.message }));
  }, [machine.id, machine.host, machine.user, machine.port]);

  async function restart(kind, name, running, label = name) {
    setBusy(name);
    try {
      const { restarted, detail } = await request('restart', { id: machine.id, kind, name });
      if (restarted) notify(running ? t('{name} foi reiniciado.', { name: label }) : t('{name} foi iniciado.', { name: label }));
      else notify(t('A VPS não concluiu a operação. {detail}', { detail }), true);
    } catch (failure) {
      notify(failure.message, true);
    } finally {
      setBusy(null);
    }
  }

  const actions = { busy, onLogs: (kind, name, label) => setLogs({ kind, name, label }), onRestart: restart };
  const select = id => { setLogs(null); onTab(id); };
  return <>
    <div className="page-header"><IconButton label={t('Voltar às máquinas')} onClick={onBack}><ArrowLeft size={18}/></IconButton>
      <div><h1>{machine.name}</h1><p className="machine-line"><span className={'state ' + tone}/>{state}<code>{address}</code></p></div>
      <IconButton label={t('Editar {name}', { name: machine.name })} onClick={onEdit}><Pencil size={16}/></IconButton></div>
    {tab !== 'terminal' && !logs && <><Health health={health} onReconnect={onReconnect}/><Alerts alerts={alerts} name={machine.name}/></>}
    <div className="tabs" role="group" aria-label={t('Seções da máquina')}>{[...tabs, ['terminal', msg('Terminal')]].filter(([id]) => id !== 'pm2' || data?.pm2?.length > 0 || tab === 'pm2').map(([id, label]) =>
      <button type="button" key={id} aria-pressed={tab === id} onClick={() => select(id)}>
        {id === 'terminal' && <SquareTerminal size={16}/>}{t(label)}{data?.[id] && <b>{id === 'services' ? data[id].filter(item => !item.system).length : data[id].length}</b>}
        {id === 'terminal' && terminals.has(machine.id) && <span className="state up" role="img" aria-label={t('Aberto')}/>}
        {tab === id && <motion.i layoutId="tab" transition={spring}/>}</button>)}</div>
    {tab === 'terminal' ? <Terminal machine={machine}/> : tab === 'files' ? <Files machine={machine} notify={notify}/>
      : tab === 'security' ? <Security machine={machine} notify={notify}/> : logs ? <Logs machine={machine} target={logs} onClose={() => setLogs(null)}/> : <>
      {error && <p className="notice" role="alert">{t(error)}</p>}
      {data?.limited && <p className="notice">{t('Sem acesso de administrador nesta máquina, alguns itens podem não aparecer. Salve a senha do usuário no cadastro para o Rubra usar o sudo.')}</p>}
      {!data ? !error && <div className="page-state" role="status"><Spinner size={22}/> {t('Lendo a máquina…')}</div>
        : tab === 'containers' ? <Containers items={data.containers} {...actions}/> : tab === 'services' ? <Services items={data.services} {...actions}/>
          : tab === 'pm2' ? <Pm2 items={data.pm2 ?? []} {...actions}/> : tab === 'sites' ? <Sites items={data.sites} onLogs={actions.onLogs} notify={notify}/> : <Ports items={data.ports}/>}
    </>}
  </>;
}
