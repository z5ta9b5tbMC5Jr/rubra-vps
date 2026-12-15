/**
 * Rubra VPS: Machine inventory with live metrics and AI permissions.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, KeyRound, Pencil, Plus, RefreshCw, Server } from 'lucide-react';
import { Mark } from './brand';
import { AccessControl, Button, CopyButton, ease, IconButton, Meter, Spinner } from './ui';

const reveal = {
  initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, scale: .97, transition: { duration: .16 } }
};

function size(kib) {
  const gib = kib / 1048576;
  return gib >= 1024 ? (gib / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' TB'
    : gib.toLocaleString('pt-BR', { maximumFractionDigits: gib < 10 ? 1 : 0 }) + ' GB';
}

function uptime(seconds) {
  const [days, hours, minutes] = [Math.floor(seconds / 86400), Math.floor(seconds / 3600), Math.floor(seconds / 60)];
  if (days) return `No ar há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  return hours ? `No ar há ${hours} h` : `No ar há ${minutes} min`;
}

function Health({ health, onRefresh }) {
  if (!health || (health.loading && !health.data)) {
    return <div className="meters loading" role="status" aria-label="Consultando a VPS">
      {[0, 1, 2].map(index => <div className="meter" key={index}><i/><i/><i/></div>)}
    </div>;
  }
  if (health.error) {
    return <div className="offline"><p>{health.error}</p><Button onClick={onRefresh}>Tentar de novo</Button></div>;
  }
  const { load, cpus, memoryKiB: memory, disk } = health.data;
  if (!load) return <p className="no-metrics">Conexão funcionando. Este sistema não informa métricas.</p>;
  return <div className="meters">
    <Meter label="Carga" ratio={load[0] / (cpus || 1)} detail={`${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'}`}/>
    <Meter label="Memória" ratio={1 - memory.available / memory.total} detail={`${size(memory.total - memory.available)} de ${size(memory.total)}`}/>
    <Meter label="Disco" ratio={disk.usedKiB / (disk.usedKiB + disk.availableKiB)} detail={`${size(disk.availableKiB)} livres`}/>
  </div>;
}

function Machine({ machine, health, index, changing, onEdit, onRefresh, onAccess }) {
  const address = `${machine.user}@${machine.host}`;
  const state = !machine.configured ? ['pending', 'Configuração pendente'] : health?.error ? ['down', 'Sem conexão']
    : health?.data ? ['up', health.data.uptimeSeconds ? uptime(health.data.uptimeSeconds) : 'Conectada'] : ['pending', 'Consultando…'];
  return <motion.article className="machine" aria-label={machine.name} layout="position" {...reveal}
    transition={{ duration: .4, delay: Math.min(index, 6) * .05, ease }}>
    <header>
      <span className={'state ' + state[0]}/>
      <div className="machine-title"><h2>{machine.name}</h2><small>{state[1]}</small></div>
      {machine.configured && <IconButton label={'Atualizar ' + machine.name} disabled={health?.loading} onClick={onRefresh}>
        {health?.loading ? <Spinner/> : <RefreshCw size={15}/>}</IconButton>}
      <IconButton label={'Editar ' + machine.name} onClick={onEdit}><Pencil size={15}/></IconButton>
    </header>
    <div className="address"><code>{address}{machine.port !== 22 && <span>:{machine.port}</span>}</code>
      <CopyButton label="Copiar comando SSH" text={`ssh ${machine.port === 22 ? '' : `-p ${machine.port} `}${address}`}/></div>
    {machine.configured ? <>
      <Health health={health} onRefresh={onRefresh}/>
      <footer><span><Bot size={15}/> Acesso da IA</span>
        <AccessControl name={'access-' + machine.id} value={machine.access} disabled={changing} onChange={onAccess}/></footer>
    </> : <div className="offline"><p>Informe a senha ou a chave para o Rubra configurar o acesso.</p>
      <Button variant="primary" onClick={onEdit}><KeyRound size={15}/> Configurar</Button></div>}
  </motion.article>;
}

function Empty({ onAdd }) {
  return <motion.div className="empty" key="empty" {...reveal} transition={{ duration: .45, ease }}>
    <div className="route" aria-hidden="true">
      <span><Bot size={24}/></span><i/><span className="route-mark"><Mark/></span><i/><span><Server size={24}/></span>
    </div>
    <h2>Conecte sua primeira VPS</h2>
    <p>Informe o IP, o usuário e a senha. O Rubra configura a chave SSH, e o Codex e o Claude passam a usar a máquina com a permissão que você escolher.</p>
    <Button variant="primary" onClick={onAdd}><Plus size={17}/> Adicionar VPS</Button>
  </motion.div>;
}

export function Machines({ inventory, machines, health, changing, onAdd, onEdit, onRefresh, onAccess, onRetry }) {
  if (inventory === 'loading') return <div className="page-state" role="status"><Spinner size={22}/> Abrindo o inventário…</div>;
  if (inventory === 'error') {
    return <div className="page-state">Não foi possível abrir o inventário. <Button onClick={onRetry}>Tentar de novo</Button></div>;
  }
  return <div className="machines"><AnimatePresence>
    {machines.map((machine, index) => <Machine key={machine.id} {...{ machine, index }} health={health[machine.id]}
      changing={changing === machine.id} onEdit={() => onEdit(machine)} onRefresh={() => onRefresh(machine)}
      onAccess={access => onAccess(machine, access)}/>)}
    {!machines.length && <Empty onAdd={onAdd}/>}
  </AnimatePresence></div>;
}
