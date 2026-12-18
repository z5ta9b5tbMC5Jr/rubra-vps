/**
 * Rubra VPS: SSH security of one machine: Rubra's key and password logins.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, ShieldAlert } from 'lucide-react';
import { t } from './i18n';
import { Button, request, Spinner } from './ui';

export function Security({ machine, notify }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    setStatus(null);
    request('security', machine.id).then(setStatus, failure => setError(failure.message));
  }, [machine.id, machine.host, machine.user, machine.port]);

  async function change(enabled) {
    setAsking(false);
    setChanging(true);
    try {
      setStatus(await request('passwordLogin', { id: machine.id, enabled }));
      notify(enabled ? t('Login por senha reativado em {name}.', { name: machine.name }) : t('Login por senha desativado em {name}.', { name: machine.name }));
    } catch (failure) {
      notify(failure.message, true);
    } finally {
      setChanging(false);
    }
  }

  if (error) return <p className="notice" role="alert">{t(error)}</p>;
  if (!status) return <div className="page-state" role="status"><Spinner size={22}/> {t('Lendo a configuração do SSH…')}</div>;
  const { password, managed, supported, limited, key } = status;
  return <div className="security">
    <section className="security-card">
      <span className="security-icon up"><KeyRound size={20}/></span>
      <div><h2>{t('Chave exclusiva do Rubra')}</h2>
        <p>{t('O Rubra, o terminal e os assistentes entram com uma chave criada só para esta máquina. Ela fica cifrada neste computador e nunca é mostrada.')}</p>
        {key && <code>{key}</code>}</div>
    </section>
    <section className="security-card">
      <span className={'security-icon ' + (password === false ? 'up' : 'warn')}>{password === false ? <ShieldCheck size={20}/> : <ShieldAlert size={20}/>}</span>
      <div><h2>{password === false ? t('Login por senha desativado') : password ? t('Login por senha ativado') : t('Login por senha desconhecido')}</h2>
        <p>{password === false
          ? managed ? t('Só quem tem uma chave autorizada entra por SSH. Robôs que tentam adivinhar senhas não conseguem mais.')
            : t('Outra configuração desta VPS já bloqueia o login por senha.')
          : password ? t('Qualquer pessoa pode tentar adivinhar a senha desta VPS. Desativar deixa entrar só quem tem uma chave autorizada, como o Rubra.')
            : t('Não foi possível ler a configuração do SSH desta máquina.')}</p>
        {limited && <p className="notice">{t('Para mudar isso, salve a senha do usuário no cadastro para o Rubra usar o sudo.')}</p>}
        {!limited && password && !supported && <p className="notice">{t('O SSH desta VPS não lê a pasta sshd_config.d. Desative o login por senha no sshd_config manualmente.')}</p>}
        {asking && <p className="notice warning">{t('Antes de continuar: depois disso, sem o Rubra deste computador você só entra pelo console do provedor. O Rubra confere que a chave dele continua funcionando e desfaz a mudança se não funcionar. O sudo continua usando a senha salva.')}</p>}
        {!limited && (password ? supported : password === false && managed) && <div className="security-actions">
          {asking ? <><Button autoFocus onClick={() => setAsking(false)}>{t('Cancelar')}</Button>
            <Button variant="danger" onClick={() => change(false)}>{t('Desativar agora')}</Button></>
            : password ? <Button disabled={changing} onClick={() => setAsking(true)}>{changing ? <Spinner/> : <ShieldCheck size={15}/>} {t('Desativar login por senha')}</Button>
              : <Button disabled={changing} onClick={() => change(true)}>{changing && <Spinner/>} {t('Reativar login por senha')}</Button>}
        </div>}</div>
    </section>
  </div>;
}
