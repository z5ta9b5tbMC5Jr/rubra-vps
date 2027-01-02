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
import { Bell, BellOff, BookOpen, Download, ListChecks, History as HistoryIcon, Languages, Moon, Plus, Server, Sun, Unplug, Waypoints } from 'lucide-react';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource/ibm-plex-mono/latin-400.css';
import { version } from '../package.json';
import { History, Requests, requestTitle } from './activity';
import { Lockup, Opening } from './brand';
import { Editor } from './editor';
import { language, msg, setLanguage, t } from './i18n';
import { MachinePage } from './machine';
import { Broadcast } from './broadcast';
import { alertText, Machines } from './machines';
import { closeTerminal } from './terminal';
import { Button, CopyButton, ease, request, Spinner, spring, Toast } from './ui';
import './style.css';

const pages = [['machines', msg('Máquinas'), Server], ['history', msg('Histórico'), HistoryIcon],
  ['integrations', msg('Assistentes'), Waypoints], ['help', msg('Como usar'), BookOpen]];
const assistants = [['codex', 'Codex', msg('CLI e aplicativo')], ['claude', 'Claude Code', msg('CLI, para todo o seu usuário')], ['desktop', 'Claude Desktop', msg('Sessões neste computador')],
  ['cursor', 'Cursor', msg('Agente do editor')], ['vscode', 'VS Code', msg('GitHub Copilot no editor e na CLI')], ['gemini', 'Gemini CLI', msg('CLI, para todo o seu usuário')], ['opencode', 'OpenCode', msg('CLI e aplicativo')]];
const states = {
  ready: ['up', msg('Conectado'), msg('Pronto para usar suas VPS.')],
  registered: ['up', msg('Registrado agora'), msg('Feche e abra o assistente para carregar o Rubra.')],
  missing: ['pending', msg('Não instalado'), msg('Instale o assistente e verifique de novo.')],
  disabled: ['pending', msg('Desativado no assistente'), msg('Ative o "rubra-vps" nas configurações do assistente.')],
  conflict: ['down', msg('Configuração diferente'), msg('Já existe um "rubra-vps" alterado ou de outro programa. O Rubra pode substituir essa entrada.')],
  error: ['down', msg('Falhou'), msg('Não foi possível ler ou gravar a configuração do assistente.')]
};
const prompts = [
  msg('Faça o deploy deste projeto na minha VPS de produção.'),
  msg('Quanto de memória e disco ainda tenho na minha VPS?'),
  msg('Configure o Nginx com HTTPS para o meu domínio na VPS.')
];

function Assistants({ integrations, checking, onCheck }) {
  // Assistants that are not installed go to the end of the list.
  const ordered = assistants.toSorted(([a], [b]) => (integrations[a] === 'missing') - (integrations[b] === 'missing'));
  return <>
    <ul className="assistants">{ordered.map(([id, name, detail]) => {
      const [tone, label, hint] = states[integrations[id]] ?? ['pending', checking ? msg('Verificando…') : msg('Não verificado'), msg('Use "Verificar" para procurar a instalação.')];
      return <li key={id}><span className={'state ' + tone}/>
        <div><h2>{name}</h2><small>{t(detail)}</small></div>
        <div className="assistant-state" role="status"><strong className={tone}>{t(label)}</strong><small>{t(hint)}</small></div>
        {!['ready', 'registered'].includes(integrations[id]) && <Button disabled={!!checking} onClick={() => onCheck(id, integrations[id] === 'conflict')}>
          {checking === id ? <Spinner/> : integrations[id] === 'conflict' ? t('Substituir') : t('Verificar')}</Button>}
      </li>;
    })}</ul>
    <section className="prompts"><h2>{t('Experimente pedir')}</h2>
      <ul>{prompts.map(prompt => <li key={prompt}><span>{t(prompt)}</span><CopyButton text={t(prompt)} label={t('Copiar pedido')}/></li>)}</ul>
    </section>
  </>;
}

const guide = [
  [msg('Cadastre a VPS'), msg('Use o IP, o usuário e a senha que o provedor enviou. O Rubra entra uma vez com a senha, instala uma chave SSH exclusiva e testa o acesso. Alguns provedores entregam um arquivo de chave no lugar da senha, e ele também serve.')],
  [msg('Escolha a permissão'), msg('**Consultas** mostra disponibilidade, CPU, memória e disco. **Aprovar** também permite comandos e envios, mas cada um espera a sua resposta no Rubra, que precisa estar aberto. **Total** permite qualquer comando sem perguntar, inclusive apagar dados. Mantenha backups das máquinas liberadas.')],
  [msg('Abra o assistente'), msg('Confira em Assistentes se o seu assistente está conectado. Se ele já estava aberto, feche e abra de novo. Depois, peça o que precisa usando o nome da máquina.')],
  [msg('Veja a máquina por dentro'), msg('Clique no cartão para ver contêineres, serviços, sites e portas, ler os logs e reiniciar o que precisar. Em **Arquivos** você navega, edita, envia e baixa arquivos. O terminal abre um SSH sem pedir a senha.')],
  [msg('Receba alertas'), msg('Com o Rubra aberto, mesmo minimizado, você recebe um aviso do Windows quando o disco passa de 90%, a memória acaba, uma máquina para de responder ou um contêiner ou serviço para. O sino no canto inferior liga e desliga os alertas.')],
  [msg('Proteja o SSH'), msg('Em **Segurança**, desative o login por senha. Assim só entra quem tem uma chave autorizada, como a do Rubra, e robôs que tentam adivinhar senhas ficam de fora.')],
  [msg('Acompanhe o que foi feito'), msg('O Histórico guarda neste computador, cifrados, os comandos e envios pedidos pelos assistentes. O Rubra oculta as senhas e os tokens que reconhece.')],
  [msg('Confira a identidade'), msg('O Rubra memoriza a identidade do servidor na primeira conexão e bloqueia o acesso se ela mudar. Ao editar uma máquina, compare o código com o do painel do provedor.')]
];

function Help() {
  return <ol className="guide">{guide.map(([title, text]) => <li key={title}><h2>{t(title)}</h2>
    <p>{t(text).split('**').map((part, index) => index % 2 ? <strong key={index}>{part}</strong> : part)}</p></li>)}</ol>;
}

function App() {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState('hidden');
  const [page, setPage] = useState('machines');
  const [theme, setTheme] = useState(() => localStorage.getItem('rubra-theme') === 'light' ? 'light' : 'dark');
  const [opened, setOpened] = useState(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const [inventory, setInventory] = useState('loading');
  const [machines, setMachines] = useState([]);
  const [health, setHealth] = useState({});
  const [changing, setChanging] = useState(null);
  const [editing, setEditing] = useState(null);
  const [integrations, setIntegrations] = useState({});
  const [checking, setChecking] = useState('all');
  const [toast, setToast] = useState(null);
  const [events, setEvents] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [update, setUpdate] = useState(null);
  const [exposed, setExposed] = useState(0);
  const [lang, setLang] = useState(language);
  const [alerts, setAlerts] = useState({});
  const [alerting, setAlerting] = useState(() => localStorage.getItem('rubra-alerts') !== 'off');
  const announced = useRef(new Set());
  const sequence = useRef(0);
  const ready = stage === 'ready';
  const start = useCallback(() => setStage(current => current === 'hidden' ? 'intro' : current), []);
  const finish = useCallback(() => setStage('ready'), []);
  const notify = (message, error = false) => setToast({ id: ++sequence.current, message, error });

  // Starts over with the current list; the last values stay on screen until new ones arrive.
  const watch = useCallback(list => {
    request('watch', list.some(machine => machine.configured)).catch(() => {});
  }, []);
  // The background checks start over with each new list, so their alerts do too.
  const inventoryList = useRef([]);
  const guard = useCallback((list, enabled) => {
    inventoryList.current = list;
    setAlerts({});
    request('alerts', enabled && list.some(machine => machine.configured)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const list = await request('list');
    setMachines(list);
    setInventory('ready');
    watch(list);
    guard(list, localStorage.getItem('rubra-alerts') !== 'off');
  }, [watch, guard]);

  const open = useCallback(() => {
    setInventory('loading');
    load().catch(() => setInventory('error'));
  }, [load]);

  useEffect(() => window.rubra.onMetrics(({ id, data, error }) =>
    setHealth(current => ({ ...current, [id]: { data, error } }))), []);
  useEffect(open, [open]);
  useEffect(() => window.rubra.onAlerts(alert => {
    const { id, key, active } = alert;
    setAlerts(current => {
      const { [key]: _, ...others } = current[id] ?? {};
      return { ...current, [id]: active ? { ...others, [key]: alert } : others };
    });
    if (!active) return;
    const name = inventoryList.current.find(machine => machine.id === id)?.name ?? alert.name;
    const text = alertText(alert, name);
    setToast({ id: ++sequence.current, message: text, error: true });
    request('attention', { title: t('Alerta do Rubra'), body: text }).catch(() => {});
  }), []);
  useEffect(() => {
    const stop = window.rubra.onEvents(setEvents);
    request('followEvents').catch(() => {});
    return stop;
  }, []);
  useEffect(() => {
    const stop = window.rubra.onUpdate(setUpdate);
    request('updateStatus').then(status => status && setUpdate(status), () => {});
    return stop;
  }, []);
  useEffect(() => {
    for (const event of events ?? []) {
      if (event.status !== 'pending' || announced.current.has(event.id)) continue;
      announced.current.add(event.id);
      request('attention', { title: t('Aprovação necessária'), body: requestTitle(event) }).catch(() => {});
    }
  }, [events]);
  useEffect(() => {
    request('integrationStatus').then(setIntegrations)
      .catch(() => setIntegrations(Object.fromEntries(assistants.map(([id]) => [id, 'error'])))).finally(() => setChecking(null));
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('rubra-theme', theme);
  }, [theme]);
  useLayoutEffect(() => { document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'; }, [lang]);
  useEffect(() => {
    function shortcut(event) {
      if (event.ctrlKey && event.key.toLowerCase() === 'n' && !event.target.closest?.('.console') && ready && inventory === 'ready') {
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

  async function decide(event, approve, minutes) {
    try {
      await request('decide', { id: event.id, approve, minutes });
      // The history process reports the change too, but the card should leave right away.
      setEvents(current => current.map(entry => entry.id === event.id ? { ...entry, status: approve ? 'approved' : 'denied' } : entry));
      if (minutes) setMachines(await request('list'));
    } catch (error) {
      notify(error.message, true);
    }
  }

  async function undo(event) {
    try {
      await request('undo', event.id);
      notify(t('Alteração desfeita.'));
    } catch (error) {
      notify(error.message, true);
    }
  }

  async function clearHistory() {
    setClearing(false);
    try {
      await request('clearHistory');
      notify(t('Histórico apagado.'));
    } catch (error) {
      notify(error.message, true);
    }
  }

  function toggleAlerts() {
    const next = !alerting;
    localStorage.setItem('rubra-alerts', next ? 'on' : 'off');
    setAlerting(next);
    guard(machines, next);
    notify(next ? t('Alertas ativados.') : t('Alertas desativados.'));
  }

  function changeLanguage() {
    const next = lang === 'pt' ? 'en' : 'pt';
    setLanguage(next);
    setLang(next);
  }

  function reconnect(machine) {
    setHealth(({ [machine.id]: _, ...others }) => others);
    watch(machines);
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
    notify(connected ? t('{name} está conectada.', { name: machine.name }) : t('Alterações salvas.'));
  }

  async function removed(machine, revoked) {
    closeTerminal(machine.id);
    setOpened(null);
    await load();
    setEditing(null);
    if (revoked) notify(t('{name} foi removida.', { name: machine.name }));
    else notify(t('{name} saiu do Rubra, mas a chave continua na VPS. Apague a linha "rubra-vps" de ~/.ssh/authorized_keys.', { name: machine.name }), true);
  }

  const shared = machines.filter(machine => machine.configured && machine.access !== 'none').length;
  const subtitle = {
    machines: inventory !== 'ready' || !machines.length ? t('Suas VPS, prontas para os assistentes de IA.')
      : machines.length === 1 ? t('1 cadastrada, {shared} com acesso da IA.', { shared })
        : t('{count} cadastradas, {shared} com acesso da IA.', { count: machines.length, shared }),
    history: t('O que os assistentes e você fizeram nas máquinas.'),
    integrations: t('O Rubra se registra sozinho nos assistentes instalados.'),
    help: t('Do cadastro ao primeiro pedido.')
  }[page];
  const connected = assistants.filter(([id]) => ['ready', 'registered'].includes(integrations[id])).length;

  const pending = (events ?? []).filter(event => event.status === 'pending').length;
  const running = (events ?? []).some(event => event.status === 'running');

  const machine = page === 'machines' && opened && machines.find(entry => entry.id === opened.id);

  return <>
    <Opening stage={stage} onStart={start} onFinish={finish}/>
    <Lockup stage={stage}/>
    <div className="shell" inert={!ready}>
      <div className="titlebar"/>
      <motion.aside initial={false} animate={{ opacity: ready ? 1 : 0, x: ready ? 0 : -14 }} transition={{ delay: ready ? .5 : 0, duration: .4, ease }}>
        <nav aria-label={t('Menu principal')}>{pages.map(([id, label, Icon]) =>
          <button type="button" key={id} aria-current={page === id ? 'page' : undefined} onClick={() => { setPage(id); setOpened(null); setBroadcasting(false); }}>
            {page === id && <motion.i layoutId="nav" transition={spring}/>}
            <Icon size={17}/><span>{t(label)}</span>
            {id === 'history' && pending > 0 && <b className="pending-count">{pending}</b>}
            {id === 'machines' && machines.length > 0 && <b>{machines.length}</b>}
            {id === 'integrations' && connected > 0 && <b>{connected}</b>}
          </button>)}</nav>
        {update && <section className="update" role="status"><strong>{t('Versão {version} pronta', { version: update.version })}</strong>
          <p>{running ? t('Aguardando o comando em execução terminar.')
            : exposed > 0 ? t('{count} assistente(s) aberto(s) vão perder a conexão. Depois de atualizar, feche e abra cada um.', { count: exposed })
            : t('Os assistentes abertos continuam conectados. Reabra-os para usar a versão nova.')}</p>
          <button type="button" disabled={running} onClick={() => request('installUpdate', { confirmed: exposed > 0 })
            .then(result => result?.exposed && setExposed(result.exposed), error => notify(error.message, true))}>
            <Download size={14}/> {exposed > 0 ? t('Atualizar mesmo assim') : t('Atualizar agora')}</button></section>}
        <div className="aside-footer"><div><button type="button" lang={lang === 'pt' ? 'en' : 'pt-BR'} onClick={changeLanguage}><Languages size={16}/> {lang === 'pt' ? 'English' : 'Português'}</button>
          <button type="button" aria-pressed={alerting} aria-label={alerting ? t('Desativar alertas') : t('Ativar alertas')}
            title={alerting ? t('Alertas ativados: avisa quando o disco enche, a memória acaba, uma máquina cai ou um contêiner ou serviço para.') : t('Alertas desativados')}
            onClick={toggleAlerts}>{alerting ? <Bell size={16}/> : <BellOff size={16}/>}</button>
          <button type="button" aria-label={theme === 'dark' ? t('Usar tema claro') : t('Usar tema escuro')} title={theme === 'dark' ? t('Usar tema claro') : t('Usar tema escuro')}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={16}/> : <Moon size={16}/>}</button></div>
          <span>{t('v{version} por Bypass-dev', { version })}</span></div>
      </motion.aside>
      <motion.main initial={false} animate={ready ? { y: 0, opacity: 1 } : reduced ? { y: 0, opacity: 0 } : { y: '102%', opacity: 1 }}
        transition={reduced ? { duration: .2 } : { duration: .78, ease: [.65, 0, .15, 1] }}>
        <div className="scroll"><AnimatePresence mode="wait" initial={false}>
          <motion.div className={'page' + (machine ? ' machine-page' : '')} key={machine ? machine.id : broadcasting && page === 'machines' ? 'broadcast' : page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: .1 } }}
            transition={{ duration: .28, ease }}>
            {machine ? <MachinePage machine={machine} health={health[machine.id]} alerts={alerts[machine.id]} tab={opened.tab} onTab={tab => setOpened({ id: machine.id, tab })}
              onBack={() => setOpened(null)} onEdit={() => setEditing({ machine })} onReconnect={() => reconnect(machine)} notify={notify}/>
              : broadcasting && page === 'machines' ? <Broadcast machines={machines} onBack={() => setBroadcasting(false)}/> : <>
            <div className="page-header"><div><h1>{t(pages.find(([id]) => id === page)[1])}</h1><p>{subtitle}</p></div>
              {page === 'machines' && machines.filter(entry => entry.configured).length > 1 &&
                <Button onClick={() => setBroadcasting(true)}><ListChecks size={16}/> {t('Comando em várias')}</Button>}
              {page === 'machines' && machines.length > 0 &&
                <Button variant="primary" title="Ctrl+N" onClick={() => setEditing({})}><Plus size={17}/> {t('Nova máquina')}</Button>}
              {page === 'integrations' && <Button disabled={!!checking} onClick={() => check()}>
                {checking === 'all' ? <Spinner/> : <Unplug size={15}/>} {checking === 'all' ? t('Verificando…') : t('Verificar todos')}</Button>}
              {page === 'history' && events?.length > 0 && (clearing ? <>
                <Button key="keep" autoFocus onClick={() => setClearing(false)}>{t('Cancelar')}</Button>
                <Button key="clear" variant="danger" onClick={clearHistory}>{t('Apagar tudo')}</Button></>
                : <Button key="ask" onClick={() => setClearing(true)}>{t('Limpar histórico')}</Button>)}
            </div>
            {page === 'machines' && <Machines {...{ inventory, machines, health, alerts, changing }} onAdd={() => setEditing({})} onOpen={(machine, tab) => setOpened({ id: machine.id, tab })}
              onEdit={machine => setEditing({ machine })} onReconnect={reconnect} onAccess={changeAccess} onRetry={open}/>}
            {page === 'history' && <History events={events} onUndo={undo}/>}
            {page === 'integrations' && <Assistants {...{ integrations, checking }} onCheck={check}/>}
            {page === 'help' && <Help/>}
            </>}
          </motion.div>
        </AnimatePresence></div>
        {ready && <Requests events={events ?? []} onDecide={decide}/>}
        <Toast toast={toast} onClose={() => setToast(null)}/>
      </motion.main>
    </div>
    <Editor target={editing} onClose={() => setEditing(null)} onSaved={saved} onRemoved={removed}/>
  </>;
}

createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user"><App/></MotionConfig>);
