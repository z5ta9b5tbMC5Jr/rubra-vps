/**
 * Rubra VPS: File manager of the machine page.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Download, File, FilePlus, Folder, FolderPlus, FolderUp, Pencil, RefreshCw, Save, TextCursorInput, Trash2, Upload } from 'lucide-react';
import { locale, t } from './i18n';
import { Button, IconButton, request, Spinner } from './ui';

// The folder of each machine survives tab and page changes.
const places = new Map();

function bytes(size) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = size > 0 ? Math.min(units.length - 1, Math.floor(Math.log(size) / Math.log(1024))) : 0;
  return (size / 1024 ** index).toLocaleString(locale(), { maximumFractionDigits: index && size / 1024 ** index < 10 ? 1 : 0 }) + ' ' + units[index];
}

const join = (folder, name) => (folder === '/' ? '' : folder) + '/' + name;

function Crumbs({ path, onOpen }) {
  const parts = path.split('/').filter(Boolean);
  const bar = useRef(null);
  // Long paths keep the current folder in view.
  useLayoutEffect(() => { bar.current.scrollLeft = bar.current.scrollWidth; }, [path]);
  return <nav ref={bar} className="crumbs" aria-label={t('Pasta atual')}>
    <button type="button" onClick={() => onOpen('/')}>/</button>
    {parts.map((part, index) => <React.Fragment key={index}>{index > 0 && <ChevronRight size={13} aria-hidden="true"/>}
      <button type="button" aria-current={index === parts.length - 1 ? 'location' : undefined}
        onClick={() => onOpen('/' + parts.slice(0, index + 1).join('/'))}>{part}</button></React.Fragment>)}
  </nav>;
}

// One line of input that replaces the row while naming something.
function NameField({ initial = '', label, onDone, onCancel }) {
  const [name, setName] = useState(initial);
  return <form className="name-field" onSubmit={event => { event.preventDefault(); if (name.trim()) onDone(name.trim()); }}>
    <input autoFocus aria-label={label} value={name} spellCheck={false} onChange={event => setName(event.target.value)}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}
      onFocus={event => { const dot = initial.lastIndexOf('.'); event.target.setSelectionRange(0, dot > 0 ? dot : initial.length); }}/>
    <Button type="submit" variant="primary">{t('Salvar')}</Button><Button onClick={onCancel}>{t('Cancelar')}</Button>
  </form>;
}

function Editor({ machine, path, onClose, notify }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const changed = file && file.content !== file.original;

  useEffect(() => {
    request('files', { id: machine.id, operation: 'read', path })
      .then(({ content }) => setFile({ content, original: content }), failure => setError(failure.message));
  }, [machine.id, path]);

  const save = useCallback(async () => {
    if (!file || saving) return;
    setSaving(true);
    try {
      await request('files', { id: machine.id, operation: 'write', path, content: file.content });
      setFile(current => ({ ...current, original: file.content }));
      notify(t('{name} foi salvo.', { name: path.split('/').pop() }));
    } catch (failure) {
      notify(failure.message, true);
    } finally {
      setSaving(false);
    }
  }, [file, saving, machine.id, path, notify]);

  const close = () => changed ? setLeaving(true) : onClose();
  return <section className="file-editor" aria-label={t('Editando {name}', { name: path })}>
    <header><IconButton autoFocus label={t('Voltar aos arquivos')} onClick={close}><ArrowLeft size={17}/></IconButton>
      <h2 title={path}>{path}</h2>
      {leaving ? <><span className="unsaved">{t('Descartar as alterações?')}</span><Button onClick={() => setLeaving(false)}>{t('Continuar editando')}</Button>
        <Button variant="danger" onClick={onClose}>{t('Descartar')}</Button></>
        : file && <Button variant="primary" title="Ctrl+S" disabled={!changed || saving} onClick={save}>{saving ? <Spinner/> : <Save size={15}/>} {t('Salvar')}</Button>}</header>
    {error ? <p className="notice" role="alert">{t(error)}</p> : !file ? <div className="page-state" role="status"><Spinner size={22}/> {t('Abrindo o arquivo…')}</div>
      : <textarea value={file.content} spellCheck={false} aria-label={t('Conteúdo de {name}', { name: path })}
        onChange={event => setFile(current => ({ ...current, content: event.target.value }))}
        onKeyDown={event => {
          if (event.ctrlKey && event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
          if (event.key === 'Tab' && !event.shiftKey) {
            event.preventDefault();
            const area = event.currentTarget;
            area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
            setFile(current => ({ ...current, content: area.value }));
          }
        }}/>}
  </section>;
}

export function Files({ machine, notify }) {
  const [path, setPath] = useState(() => places.get(machine.id) ?? '');
  const [listing, setListing] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [naming, setNaming] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(null);
  const current = useRef(0);

  const load = useCallback(async target => {
    const call = ++current.current;
    setLoading(true);
    try {
      const result = await request('files', { id: machine.id, operation: 'list', path: target });
      if (call !== current.current) return;
      setListing(result);
      setError(null);
      setPath(result.path);
      places.set(machine.id, result.path);
    } catch (failure) {
      if (call === current.current) setError(failure.message);
    } finally {
      if (call === current.current) setLoading(false);
    }
  }, [machine.id]);

  useEffect(() => { load(places.get(machine.id) ?? ''); }, [load, machine.id]);

  async function act(label, work, success) {
    setBusy(label);
    try {
      const result = await work();
      if (result !== null && success) notify(success(result));
      await load(path);
    } catch (failure) {
      notify(failure.message, true);
    } finally {
      setBusy(null);
    }
  }

  const named = name => {
    const { kind, entry } = naming;
    setNaming(null);
    if (kind === 'rename') {
      act(entry.name, () => request('files', { id: machine.id, operation: 'rename', path: join(path, entry.name), name }));
    } else {
      act(kind, () => request('files', { id: machine.id, operation: 'create', path, name, folder: kind === 'folder' }),
        () => kind === 'folder' ? t('Pasta {name} criada.', { name }) : t('Arquivo {name} criado.', { name }));
    }
  };
  const upload = folders => act('upload', () => request('filesUpload', { id: machine.id, path, folders }),
    ({ sent }) => sent === 1 ? t('1 item enviado.') : t('{count} itens enviados.', { count: sent }));
  const download = entry => act(entry.name, () => request('filesDownload', { id: machine.id, path: join(path, entry.name), name: entry.name, folder: entry.folder }),
    () => t('{name} foi baixado.', { name: entry.name }));
  const remove = entry => {
    setDeleting(null);
    act(entry.name, () => request('files', { id: machine.id, operation: 'delete', path: join(path, entry.name) }), () => t('{name} foi apagado.', { name: entry.name }));
  };

  if (editing) return <Editor machine={machine} path={editing} notify={notify} onClose={() => setEditing(null)}/>;
  const entries = listing?.entries ?? [];
  return <section className="files">
    <div className="files-bar">
      <IconButton label={t('Pasta acima')} disabled={!listing || path === '/'} onClick={() => load(path.replace(/\/[^/]+$/, '') || '/')}><ArrowLeft size={16}/></IconButton>
      {listing && <Crumbs path={path} onOpen={load}/>}
      <div className="files-actions">
        <IconButton label={t('Nova pasta')} disabled={!listing || !!busy} onClick={() => setNaming({ kind: 'folder' })}><FolderPlus size={16}/></IconButton>
        <IconButton label={t('Novo arquivo')} disabled={!listing || !!busy} onClick={() => setNaming({ kind: 'file' })}><FilePlus size={16}/></IconButton>
        <IconButton label={t('Enviar pasta')} disabled={!listing || !!busy} onClick={() => upload(true)}><FolderUp size={16}/></IconButton>
        <Button disabled={!listing || !!busy} onClick={() => upload(false)}>{busy === 'upload' ? <Spinner/> : <Upload size={15}/>} {t('Enviar arquivos')}</Button>
        <IconButton label={t('Atualizar')} disabled={loading} onClick={() => load(path)}>{loading && listing ? <Spinner/> : <RefreshCw size={15}/>}</IconButton>
      </div>
    </div>
    {listing?.limited && <p className="notice">{t('Sem acesso de administrador nesta máquina: você vê e altera só o que o usuário {user} pode.', { user: machine.user })}</p>}
    {error && <p className="notice" role="alert">{t(error)}</p>}
    {!listing ? !error && <div className="page-state" role="status"><Spinner size={22}/> {t('Abrindo a pasta…')}</div> : <div className="rows"><ul>
      {naming && naming.kind !== 'rename' && <li className="naming">{naming.kind === 'folder' ? <Folder size={18}/> : <File size={18}/>}
        <NameField label={naming.kind === 'folder' ? t('Nome da nova pasta') : t('Nome do novo arquivo')} onDone={named} onCancel={() => setNaming(null)}/></li>}
      {entries.map(entry => {
        const Icon = entry.folder ? Folder : File;
        if (naming?.kind === 'rename' && naming.entry.name === entry.name) {
          return <li key={entry.name} className="naming"><Icon size={18}/>
            <NameField initial={entry.name} label={t('Novo nome de {name}', { name: entry.name })} onDone={named} onCancel={() => setNaming(null)}/></li>;
        }
        const open = () => entry.folder ? load(join(path, entry.name)) : setEditing(join(path, entry.name));
        return <li key={entry.name}>
          <Icon size={18} className={entry.folder ? 'folder' : 'file'} aria-hidden="true"/>
          <div className="row-title"><button type="button" className="file-name" title={entry.name} onClick={open}>{entry.name}{entry.link && <small> ↗</small>}</button>
            <small>{[!entry.folder && bytes(entry.size), new Date(entry.modified * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }), entry.owner].filter(Boolean).join(' · ')}</small></div>
          <div className="row-actions">{deleting === entry.name ? <>
            <Button autoFocus onClick={() => setDeleting(null)}>{t('Cancelar')}</Button>
            <Button variant="danger" onClick={() => remove(entry)}>{t('Apagar')}</Button></> : busy === entry.name ? <Spinner/> : <>
            {!entry.folder && <IconButton label={t('Editar {name}', { name: entry.name })} disabled={!!busy} onClick={open}><Pencil size={15}/></IconButton>}
            <IconButton label={t('Baixar {name}', { name: entry.name })} disabled={!!busy} onClick={() => download(entry)}><Download size={15}/></IconButton>
            <IconButton label={t('Renomear {name}', { name: entry.name })} disabled={!!busy} onClick={() => setNaming({ kind: 'rename', entry })}><TextCursorInput size={15}/></IconButton>
            <IconButton label={t('Apagar {name}', { name: entry.name })} disabled={!!busy} onClick={() => setDeleting(entry.name)}><Trash2 size={15}/></IconButton></>}</div>
        </li>;
      })}
      {!entries.length && !naming && <li className="rows-empty">{t('Pasta vazia.')}</li>}
    </ul>{listing.truncated && <p className="rows-note">{t('Mostrando os primeiros 5.000 itens.')}</p>}</div>}
  </section>;
}
