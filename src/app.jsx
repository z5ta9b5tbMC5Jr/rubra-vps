/**
 * Rubra VPS: Application shell: navigation, pages and shared state.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { BookOpen, Moon, Plus, RefreshCw, Server, Sun, Unplug, Waypoints } from 'lucide-react';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource/ibm-plex-mono/latin-400.css';
import { version } from '../package.json';
import { Lockup, Opening } from './brand';
import { Editor } from './editor';
import { Machines } from './machines';
import { Button, CopyButton, ease, request, Spinner, spring, Toast } from './ui';
import './style.css';

const pages = [['machines', 'Máquinas', Server], ['integrations', 'Assistentes', Waypoints], ['help', 'Como usar', BookOpen]];
const assistants = [['codex', 'Codex', 'CLI e aplicativo'], ['claude', 'Claude Code', 'CLI, para todo o seu usuário'], ['desktop', 'Claude Desktop', 'Sessões neste computador']];
const states = {
  ready: ['up', 'Conectado', 'Pronto para usar suas VPS.'],
  registered: ['up', 'Registrado agora', 'Feche e abra o assistente para carregar o Rubra.'],
  missing: ['pending', 'Não instalado', 'Instale o assistente e verifique de novo.'],
  disabled: ['pending', 'Desativado no assistente', 'Ative o "rubra-vps" nas configurações do assistente.'],
  conflict: ['down', 'Configuração diferente', 'Já existe um "rubra-vps" alterado ou de outro programa. O Rubra pode substituir essa entrada.'],
  error: ['down', 'Falhou', 'Não foi possível ler ou gravar a configuração do assistente.']
};
const prompts = [
  'Faça o deploy deste projeto na minha VPS de produção.',
  'Quanto de memória e disco ainda tenho na minha VPS?',
  'Configure o Nginx com HTTPS para o meu domínio na VPS.'
];

function Assistants({ integrations, checking, onCheck }) {
  return <>
    <ul className="assistants">{assistants.map(([id, name, detail]) => {
      const [tone, label, hint] = states[integrations[id]] ?? ['pending', checking ? 'Verificando…' : 'Não verificado', 'Use "Verificar" para procurar a instalação.'];
      return <li key={id}><span className={'state ' + tone}/>
        <div><h2>{name}</h2><small>{detail}</small></div>
        <div className="assistant-state" role="status"><strong className={tone}>{label}</strong><small>{hint}</small></div>
        {!['ready', 'registered'].includes(integrations[id]) && <Button disabled={!!checking} onClick={() => onCheck(id, integrations[id] === 'conflict')}>
          {checking === id ? <Spinner/> : integrations[id] === 'conflict' ? 'Substituir' : 'Verificar'}</Button>}
      </li>;
    })}</ul>
    <section className="prompts"><h2>Experimente pedir</h2>
      <ul>{prompts.map(prompt => <li key={prompt}><span>{prompt}</span><CopyButton text={prompt} label="Copiar pedido"/></li>)}</ul>
    </section>
  </>;
}

function Help() {
  return <ol className="guide">
    <li><h2>Cadastre a VPS</h2><p>Use o IP, o usuário e a senha que o provedor enviou. O Rubra entra uma vez com a senha, instala uma chave SSH exclusiva e testa o acesso. Alguns provedores entregam um arquivo de chave no lugar da senha, e ele também serve.</p></li>
    <li><h2>Escolha a permissão</h2><p><strong>Consultas</strong> mostra disponibilidade, CPU, memória e disco. <strong>Total</strong> permite qualquer comando do usuário cadastrado, inclusive apagar dados. Mantenha backups das máquinas liberadas.</p></li>
    <li><h2>Abra o assistente</h2><p>Confira em Assistentes se o Codex ou o Claude está conectado. Se ele já estava aberto, feche e abra de novo. Depois, peça o que precisa usando o nome da máquina.</p></li>
    <li><h2>Confira a identidade</h2><p>O Rubra memoriza a identidade do servidor na primeira conexão e bloqueia o acesso se ela mudar. Ao editar uma máquina, compare o código com o do painel do provedor.</p></li>
  </ol>;
}

function App() {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState('hidden');
  const [page, setPage] = useState('machines');
  const [theme, setTheme] = useState(() => localStorage.getItem('rubra-theme') === 'light' ? 'light' : 'dark');
  const [inventory, setInventory] = useState('loading');
  const [machines, setMachines] = useState([]);
  const [health, setHealth] = useState({});
  const [changing, setChanging] = useState(null);
  const [editing, setEditing] = useState(null);
  const [integrations, setIntegrations] = useState({});
  const [checking, setChecking] = useState('all');
  const [toast, setToast] = useState(null);
  const sequence = useRef(0);
  const ready = stage === 'ready';
  const start = useCallback(() => setStage(current => current === 'hidden' ? 'intro' : current), []);
  const finish = useCallback(() => setStage('ready'), []);
  const notify = (message, error = false) => setToast({ id: ++sequence.current, message, error });

  const inspect = useCallback(async machine => {
    const update = change => setHealth(current => ({ ...current, [machine.id]: { ...current[machine.id], ...change } }));
    update({ loading: true });
    try {
      update({ loading: false, error: null, data: await request('probe', machine.id) });
    } catch (error) {
      update({ loading: false, error: error.message, data: null });
    }
  }, []);

  const load = useCallback(async () => {
    const list = await request('list');
    setMachines(list);
    setInventory('ready');
    return list;
  }, []);

  const open = useCallback(() => {
    setInventory('loading');
    load().then(list => list.filter(machine => machine.configured).forEach(inspect), () => setInventory('error'));
  }, [load, inspect]);

  useEffect(open, [open]);
  useEffect(() => {
    request('integrationStatus').then(setIntegrations)
      .catch(() => setIntegrations({ codex: 'error', claude: 'error', desktop: 'error' })).finally(() => setChecking(null));
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('rubra-theme', theme);
  }, [theme]);
  useEffect(() => {
    function shortcut(event) {
      if (event.ctrlKey && event.key.toLowerCase() === 'n' && ready && inventory === 'ready') {
        event.preventDefault();
        setPage('machines');
        setEditing(current => current ?? {});
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [ready, inventory]);

  async function changeAccess(machine, access) {
    setChanging(machine.id);
    try {
      const saved = await request('save', { ...machine, access });
      setMachines(current => current.map(entry => entry.id === saved.id ? saved : entry));
    } catch (error) {
      notify(error.message, true);
    } finally {
      setChanging(null);
    }
  }

  async function check(client, force) {
    setChecking(client ?? 'all');
    try {
      const result = await request('integrate', { client, force });
      setIntegrations(current => ({ ...current, ...result }));
    } catch (error) {
      notify(error.message, true);
    } finally {
      setChecking(null);
    }
  }

  async function saved(machine, connected) {
    await load();
    setEditing(null);
    notify(connected ? `${machine.name} está conectada.` : 'Alterações salvas.');
    if (connected && machine.configured) inspect(machine);
  }

  async function removed(machine, revoked) {
    await load();
    setEditing(null);
    if (revoked) notify(`${machine.name} foi removida.`);
    else notify(`${machine.name} saiu do Rubra, mas a chave continua na VPS. Apague a linha "rubra-vps" de ~/.ssh/authorized_keys.`, true);
  }

  const shared = machines.filter(machine => machine.configured && machine.access !== 'none').length;
  const subtitle = {
    machines: inventory !== 'ready' || !machines.length ? 'Suas VPS, prontas para os assistentes de IA.'
      : `${machines.length} ${machines.length === 1 ? 'cadastrada' : 'cadastradas'}, ${shared} com acesso da IA.`,
    integrations: 'O Rubra se registra sozinho nos assistentes instalados.',
    help: 'Do cadastro ao primeiro pedido.'
  }[page];
  const connected = assistants.filter(([id]) => ['ready', 'registered'].includes(integrations[id])).length;

  return <>
    <Opening stage={stage} onStart={start} onFinish={finish}/>
    <Lockup stage={stage}/>
    <div className="shell" inert={!ready}>
      <div className="titlebar"/>
      <motion.aside initial={false} animate={{ opacity: ready ? 1 : 0, x: ready ? 0 : -14 }} transition={{ delay: ready ? .5 : 0, duration: .4, ease }}>
        <nav aria-label="Menu principal">{pages.map(([id, label, Icon]) =>
          <button type="button" key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>
            {page === id && <motion.i layoutId="nav" transition={spring}/>}
            <Icon size={17}/><span>{label}</span>
            {id === 'machines' && machines.length > 0 && <b>{machines.length}</b>}
            {id === 'integrations' && connected > 0 && <b>{connected}</b>}
          </button>)}</nav>
        <div className="aside-footer"><span>v{version} por Bypass-dev</span>
          <button type="button" aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} title={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={16}/> : <Moon size={16}/>}</button></div>
      </motion.aside>
      <motion.main initial={false} animate={ready ? { y: 0, opacity: 1 } : reduced ? { y: 0, opacity: 0 } : { y: '102%', opacity: 1 }}
        transition={reduced ? { duration: .2 } : { duration: .78, ease: [.65, 0, .15, 1] }}>
        <div className="scroll"><AnimatePresence mode="wait" initial={false}>
          <motion.div className="page" key={page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: .1 } }}
            transition={{ duration: .28, ease }}>
            <div className="page-header"><div><h1>{pages.find(([id]) => id === page)[1]}</h1><p>{subtitle}</p></div>
              {page === 'machines' && machines.length > 0 && <>
                <Button onClick={() => machines.filter(machine => machine.configured).forEach(inspect)}
                  disabled={Object.values(health).some(entry => entry.loading)}><RefreshCw size={15}/> Atualizar</Button>
                <Button variant="primary" title="Ctrl+N" onClick={() => setEditing({})}><Plus size={17}/> Nova máquina</Button></>}
              {page === 'integrations' && <Button disabled={!!checking} onClick={() => check()}>
                {checking === 'all' ? <Spinner/> : <Unplug size={15}/>} {checking === 'all' ? 'Verificando…' : 'Verificar todos'}</Button>}
            </div>
            {page === 'machines' && <Machines {...{ inventory, machines, health, changing }} onAdd={() => setEditing({})}
              onEdit={machine => setEditing({ machine })} onRefresh={inspect} onAccess={changeAccess} onRetry={open}/>}
            {page === 'integrations' && <Assistants {...{ integrations, checking }} onCheck={check}/>}
            {page === 'help' && <Help/>}
          </motion.div>
        </AnimatePresence></div>
        <Toast toast={toast} onClose={() => setToast(null)}/>
      </motion.main>
    </div>
    <Editor target={editing} onClose={() => setEditing(null)} onSaved={saved} onRemoved={removed}/>
  </>;
}

createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user"><App/></MotionConfig>);
