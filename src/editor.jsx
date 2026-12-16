/**
 * Rubra VPS: Side panel that adds, edits, connects and removes a machine.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Eye, EyeOff, FileKey2, Trash2, TriangleAlert, X } from 'lucide-react';
import { msg, t } from './i18n';
import { accessLevels, Button, ease, IconButton, request, Spinner } from './ui';

const blank = { name: '', host: '', user: 'root', port: 22, access: 'read', password: '', key: '' };
const steps = [
  ['connect', msg('Entrando na VPS')],
  ['install', msg('Instalando a chave exclusiva')],
  ['verify', msg('Testando o acesso com a chave')],
  ['store', msg('Cifrando e salvando os dados')]
];

function Progress({ host, step }) {
  const current = steps.findIndex(([id]) => id === step);
  return <motion.div className="progress" key="progress" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <h3>{t('Configurando {host}', { host })}</h3>
    <ol>{steps.map(([id, label], index) => <li key={id} className={index < current ? 'done' : index === current ? 'current' : ''}>
      <span>{index < current ? <Check size={14}/> : index === current ? <Spinner size={14}/> : null}</span>{t(label)}</li>)}</ol>
    <p>{t('Isso costuma levar alguns segundos.')}</p>
  </motion.div>;
}

function Form({ machine, onClose, onSaved, onRemoved, onBusy }) {
  const [profile, setProfile] = useState({ ...blank, ...machine });
  const [keyName, setKeyName] = useState('');
  const [method, setMethod] = useState('password');
  const [visible, setVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [operation, setOperation] = useState(null);
  const [step, setStep] = useState(null);
  const [error, setError] = useState(null);
  const nameInput = useRef(null);
  const body = useRef(null);
  const moved = machine && ['host', 'user', 'port'].some(key => String(machine[key]) !== String(profile[key]).trim());
  const connecting = !machine || moved || profile.password !== '' || profile.key !== '' ||
    (!machine.configured && profile.access !== 'none');
  const field = (key, value) => setProfile(current => ({ ...current, [key]: value }));
  const input = key => ({ value: profile[key], onChange: event => field(key, event.target.value), spellCheck: false, autoComplete: 'off' });

  useEffect(() => { nameInput.current.focus(); }, []);
  useEffect(() => window.rubra.onProgress(setStep), []);

  async function perform(id, action) {
    setOperation(id);
    setError(null);
    onBusy(true);
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
      setConfirming(false);
      body.current?.scrollTo({ top: 0 });
    } finally {
      setOperation(null);
      setStep(null);
      onBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (operation) return;
    if (connecting) setStep('connect');
    perform('save', async () => {
      const saved = await request('save', { ...profile, [method === 'password' ? 'key' : 'password']: '' });
      await onSaved(saved, connecting);
    });
  }

  async function chooseKey(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 65536) {
      setError(t('O arquivo escolhido é grande demais para ser uma chave SSH.'));
      return;
    }
    setKeyName(file.name);
    field('key', await file.text());
  }

  return <motion.form className="drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
    transition={{ duration: .38, ease }} onSubmit={submit}>
    <header><h2 id="editor-title">{machine ? t('Editar máquina') : t('Nova máquina')}</h2>
      <IconButton label={t('Fechar')} disabled={!!operation} onClick={onClose}><X size={18}/></IconButton></header>
    <div className="drawer-body" ref={body}>
      <AnimatePresence>{step && <Progress host={profile.host} step={step}/>}</AnimatePresence>
      <div className="fields" inert={!!operation} data-hidden={!!step}>
        {error && <div className="form-error" role="alert"><TriangleAlert size={17}/><span>{error}</span></div>}
        <label>{t('Nome')}<input ref={nameInput} required maxLength={60} placeholder={t('Produção')} {...input('name')}/></label>
        <div className="pair"><label>{t('IP ou domínio')}<input className="mono" required maxLength={253} placeholder="203.0.113.10" {...input('host')}/></label>
          <label>{t('Porta')}<input className="mono" required type="number" min="1" max="65535" {...input('port')}/></label></div>
        <label>{t('Usuário')}<input className="mono" required maxLength={32} placeholder="root" {...input('user')}/></label>

        <div className="credential">
          {method === 'password' ? <label>{t('Senha')}
            <span className="password"><input type={visible ? 'text' : 'password'} {...input('password')}
              placeholder={machine?.hasPassword && !moved ? t('Salva. Preencha só para trocar') : machine?.configured && !moved ? t('Opcional, a chave já está configurada') : t('A que o provedor enviou')}/>
              <IconButton label={visible ? t('Ocultar senha') : t('Mostrar senha')} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={16}/> : <Eye size={16}/>}</IconButton></span>
          </label> : <label className="file">{t('Arquivo de chave')}
            <span><FileKey2 size={18}/>{keyName || t('Escolher arquivo .pem ou id_ed25519')}</span>
            <input type="file" onChange={chooseKey}/></label>}
          <button type="button" className="link" onClick={() => setMethod(method === 'password' ? 'key' : 'password')}>
            {method === 'password' ? t('Meu provedor usa arquivo de chave') : t('Usar senha')}</button>
        </div>

        <fieldset className="choices"><legend>{t('O que a IA pode fazer nesta máquina')}</legend>
          {accessLevels.map(level => <label key={level.value}>
            <input type="radio" name="access" value={level.value} checked={profile.access === level.value} onChange={() => field('access', level.value)}/>
            <span><strong>{t(level.long ?? level.label)}</strong>{t(level.detail)}</span></label>)}
        </fieldset>
        {machine?.fingerprint && <div className="fingerprint">{t('Identidade do servidor')}<code>{machine.fingerprint}</code></div>}
      </div>
    </div>
    {/* Keys stop a clicked button from turning into the submit button during the same click. */}
    <footer>{confirming ? <>
      <p>{t('Também apaga a chave na VPS.')}</p>
      <Button key="cancel" autoFocus disabled={!!operation} onClick={() => setConfirming(false)}>{t('Cancelar')}</Button>
      <Button key="confirm" variant="danger" disabled={!!operation} onClick={() => perform('remove', async () => {
        const { revoked } = await request('remove', machine.id);
        await onRemoved(machine, revoked);
      })}>{operation === 'remove' ? <><Spinner/> {t('Removendo…')}</> : t('Remover máquina')}</Button>
    </> : <>
      {machine && <Button key="remove" variant="quiet" disabled={!!operation} onClick={() => setConfirming(true)}><Trash2 size={15}/> {t('Remover')}</Button>}
      <Button key="submit" variant="primary" type="submit" disabled={!!operation}>
        {operation === 'save' ? <><Spinner/> {step ? t('Conectando…') : t('Salvando…')}</> : connecting ? t('Conectar e salvar') : t('Salvar')}</Button>
    </>}</footer>
  </motion.form>;
}

// `target` is null when closed, {} for a new machine and { machine } when editing.
export function Editor({ target, onClose, ...events }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    if (target && !dialog.current.open) dialog.current.showModal();
  }, [target]);
  return <dialog ref={dialog} aria-labelledby="editor-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <AnimatePresence onExitComplete={() => dialog.current.close()}>
      {target && <motion.div className="drawer-stage" key="editor" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: .25 }} onPointerDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
        <Form machine={target.machine} onClose={onClose} onBusy={setBusy} {...events}/>
      </motion.div>}
    </AnimatePresence>
  </dialog>;
}
