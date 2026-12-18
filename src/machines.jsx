/**
 * Rubra VPS: Machine inventory with live metrics and AI permissions.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, KeyRound, Pencil, Plus, Server, SquareTerminal, TriangleAlert } from 'lucide-react';
import { Mark } from './brand';
import { locale, t } from './i18n';
import { useTerminals } from './terminal';
import { AccessControl, Button, CopyButton, ease, IconButton, Meter, Spinner } from './ui';

const reveal = {
  initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, scale: .97, transition: { duration: .16 } }
};

function size(kib) {
  const gib = kib / 1048576;
  return gib >= 1024 ? (gib / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 }) + ' TB'
    : gib.toLocaleString(locale(), { maximumFractionDigits: gib < 10 ? 1 : 0 }) + ' GB';
}

function uptime(seconds) {
  const [days, hours, minutes] = [Math.floor(seconds / 86400), Math.floor(seconds / 3600), Math.floor(seconds / 60)];
  if (days) return days === 1 ? t('No ar há 1 dia') : t('No ar há {count} dias', { count: days });
  return hours ? t('No ar há {count} h', { count: hours }) : t('No ar há {count} min', { count: minutes });
}

export function Health({ health, onReconnect }) {
  if (!health) {
    return <div className="meters loading" role="status" aria-label={t('Consultando a VPS')}>
      {[0, 1, 2].map(index => <div className="meter" key={index}><i/><i/><i/></div>)}
    </div>;
  }
  if (health.error) {
    return <div className="offline"><p>{t(health.error)}</p><Button onClick={onReconnect}>{t('Tentar de novo')}</Button></div>;
  }
  const { cpuUsage, cpus, memoryKiB: memory, disk } = health.data;
  if (cpuUsage === undefined) return <p className="no-metrics">{t('Conexão funcionando. Este sistema não informa métricas.')}</p>;
  return <div className="meters">
    <Meter label="CPU" ratio={cpuUsage} detail={cpus === 1 ? t('1 núcleo') : t('{count} núcleos', { count: cpus })}/>
    <Meter label={t('Memória')} ratio={1 - memory.available / memory.total} detail={t('{used} de {total}', { used: size(memory.total - memory.available), total: size(memory.total) })}/>
    <Meter label={t('Disco')} ratio={disk.usedKiB / (disk.usedKiB + disk.availableKiB)} detail={t('{size} livres', { size: size(disk.availableKiB) })}/>
  </div>;
}

const percent = value => Math.round(value * 100);

// Describes an alert from the background checks.
export function alertText(alert, name) {
  switch (alert.key.split(':')[0]) {
    case 'disk': return t('Disco de {name} em {percent}%', { name, percent: percent(alert.value) });
    case 'memory': return t('Memória de {name} quase esgotada, {percent}% livre', { name, percent: percent(alert.value) });
    case 'offline': return t('{name} não responde há alguns minutos', { name });
    case 'access': return t('{name} recusou o acesso do Rubra', { name });
    case 'container': return t('O contêiner {item} parou em {name}', { name, item: alert.name });
    default: return t('O serviço {item} falhou em {name}', { name, item: alert.name.replace(/\.service$/, '') });
  }
}

export function Alerts({ alerts, name }) {
  const list = Object.values(alerts ?? {});
  if (!list.length) return null;
  return <ul className="alerts" aria-label={t('Alertas')}>{list.map(alert => <li key={alert.key}><TriangleAlert size={14}/>
    <span>{alertText(alert, name ?? alert.machine)}</span></li>)}</ul>;
}

export function machineState(machine, health) {
  if (!machine.configured) return ['pending', t('Configuração pendente')];
  if (health?.error) return ['down', t('Sem conexão')];
  if (!health?.data) return ['pending', t('Consultando…')];
  return ['up', health.data.uptimeSeconds ? uptime(health.data.uptimeSeconds) : t('Conectada')];
}

function Machine({ machine, health, alerts, index, changing, terminal, onOpen, onEdit, onReconnect, onAccess }) {
  const address = `${machine.user}@${machine.host}`;
  const state = machineState(machine, health);
  const grantedUntil = machine.allowUntil * 1000 > Date.now() && new Date(machine.allowUntil * 1000);
  return <motion.article className={'machine' + (machine.configured ? ' opens' : '')} aria-label={machine.name} layout="position" {...reveal}
    transition={{ duration: .4, delay: Math.min(index, 6) * .05, ease }}>
    <header>
      <span className={'state ' + state[0] + (health?.data ? ' live' : '')}/>
      <div className="machine-title"><h2>{machine.configured ? <button type="button" onClick={() => onOpen('containers')}>{machine.name}</button> : machine.name}</h2><small>{state[1]}</small></div>
      {machine.configured && <IconButton className={terminal ? 'active' : ''} label={terminal ? t('Voltar ao terminal de {name}', { name: machine.name }) : t('Abrir terminal de {name}', { name: machine.name })}
        onClick={() => onOpen('terminal')}><SquareTerminal size={17}/></IconButton>}
      <IconButton label={t('Editar {name}', { name: machine.name })} onClick={onEdit}><Pencil size={15}/></IconButton>
    </header>
    <div className="address"><code>{address}{machine.port !== 22 && <span>:{machine.port}</span>}</code>
      <CopyButton label={t('Copiar comando SSH')} text={`ssh ${machine.port === 22 ? '' : `-p ${machine.port} `}${address}`}/></div>
    {machine.configured ? <>
      <Health health={health} onReconnect={onReconnect}/>
      <Alerts alerts={alerts} name={machine.name}/>
      <footer><div><span><Bot size={15}/> {t('Acesso da IA')}</span>
        {grantedUntil && <span className="granted">{t('Liberada até {time}', { time: grantedUntil.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })}
          <button type="button" className="link" disabled={changing} onClick={() => onAccess('ask')}>{t('Encerrar')}</button></span>}</div>
        <AccessControl name={'access-' + machine.id} value={machine.access} disabled={changing} onChange={onAccess}/></footer>
    </> : <div className="offline"><p>{t('Informe a senha ou a chave para o Rubra configurar o acesso.')}</p>
      <Button variant="primary" onClick={onEdit}><KeyRound size={15}/> {t('Configurar')}</Button></div>}
  </motion.article>;
}

function Empty({ onAdd }) {
  return <motion.div className="empty" key="empty" {...reveal} transition={{ duration: .45, ease }}>
    <div className="route" aria-hidden="true">
      <span><Bot size={24}/></span><i/><span className="route-mark"><Mark/></span><i/><span><Server size={24}/></span>
    </div>
    <h2>{t('Conecte sua primeira VPS')}</h2>
    <p>{t('Informe o IP, o usuário e a senha. O Rubra configura a chave SSH, e os seus assistentes passam a usar a máquina com a permissão que você escolher.')}</p>
    <Button variant="primary" onClick={onAdd}><Plus size={17}/> {t('Adicionar VPS')}</Button>
  </motion.div>;
}

export function Machines({ inventory, machines, health, alerts, changing, onAdd, onOpen, onEdit, onReconnect, onAccess, onRetry }) {
  const terminals = useTerminals();
  if (inventory === 'loading') return <div className="page-state" role="status"><Spinner size={22}/> {t('Abrindo o inventário…')}</div>;
  if (inventory === 'error') {
    return <div className="page-state">{t('Não foi possível abrir o inventário.')} <Button onClick={onRetry}>{t('Tentar de novo')}</Button></div>;
  }
  return <div className="machines"><AnimatePresence>
    {machines.map((machine, index) => <Machine key={machine.id} {...{ machine, index }} health={health[machine.id]} alerts={alerts[machine.id]}
      changing={changing === machine.id} terminal={terminals.has(machine.id)} onOpen={tab => onOpen(machine, tab)} onEdit={() => onEdit(machine)} onReconnect={() => onReconnect(machine)}
      onAccess={access => onAccess(machine, access)}/>)}
    {!machines.length && <Empty onAdd={onAdd}/>}
  </AnimatePresence></div>;
}
