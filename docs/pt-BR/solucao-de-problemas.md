# Solução de problemas

[English](../en/troubleshooting.md) · [Voltar ao início](../../README.md)

## Conexão

| Mensagem | O que fazer |
|---|---|
| A VPS recusou o usuário ou a senha | Confira os dados. Alguns provedores bloqueiam senha para `root`: use outro usuário ou o arquivo de chave |
| A VPS não respondeu | Confira o IP, a porta, o firewall do provedor e se a máquina está ligada |
| A VPS recusou a conexão nessa porta | O endereço respondeu, mas não há SSH nessa porta. Confirme a porta no painel |
| Endereço não encontrado | Confira o domínio ou use o IP |
| A identidade desta VPS mudou | Se você reinstalou o servidor, remova a máquina e cadastre de novo. Se não, não prossiga e fale com o provedor |
| A VPS exige a troca da senha no primeiro acesso | Entre uma vez pelo console do provedor, troque a senha e use a nova |
| A VPS não aceitou a chave | A chave foi apagada da VPS. Edite a máquina e informe a senha para reinstalá-la |
| A chave foi instalada, mas a VPS não aceita login por chave | Habilite `PubkeyAuthentication yes` no `sshd_config` e reinicie o SSH |
| O arquivo escolhido não é uma chave privada SSH | Use uma chave OpenSSH ou PEM. Arquivos `.ppk` do PuTTY precisam ser convertidos no PuTTYgen |
| O Windows não conseguiu abrir os dados protegidos | O banco veio de outra conta ou computador. Cadastre as máquinas novamente |

## Assistentes

| Estado | O que fazer |
|---|---|
| Não instalado | Instale o assistente e clique em **Verificar** |
| Registrado agora | Feche o assistente por completo e abra de novo |
| Configuração diferente | Já existe um `rubra-vps` personalizado ou de outro programa. Clique em **Substituir** para usar a configuração do Rubra. Entradas de outra instalação do Rubra são atualizadas sozinhas |
| Desativado no assistente | Ative o `rubra-vps` nas configurações do assistente |
| Falhou | Confira se o arquivo de configuração do assistente é válido e se você pode gravá-lo |

**O assistente não vê a máquina:** a permissão precisa ser **Consultas**, **Aprovar** ou **Total**, e o cadastro não pode estar pendente.

**O assistente diz que a VPS exige aprovação:** abra o Rubra e repita o pedido. Ele pode ficar minimizado.

**O assistente perdeu o Rubra depois de uma atualização:** feche e abra o assistente.

**O comando atinge o tempo limite:** peça ao assistente para executar a tarefa em segundo plano e acompanhar o log. O cliente MCP também pode ter um limite próprio.

## O Windows alerta sobre o instalador

O instalador ainda não tem assinatura digital. Antes de executar, confira se o arquivo é o mesmo gerado pelo GitHub Actions:

```powershell
Get-FileHash .\Rubra-VPS-Setup-<versão>-x64.exe -Algorithm SHA256
```

Compare o resultado com `SHA256SUMS.txt`, na mesma release. Com o [GitHub CLI](https://cli.github.com), dá para verificar também a origem:

```powershell
gh attestation verify .\Rubra-VPS-Setup-<versão>-x64.exe --repo z5ta9b5tbMC5Jr/rubra-vps
```

Se estiver tudo certo, clique em **Mais informações** e em **Executar assim mesmo**.

## Não resolveu?

[Abra uma issue](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/issues) com a versão do Rubra, o sistema da VPS e a mensagem de erro. Não inclua senha, chave ou IP.

---

Rubra VPS, por Bypass-dev. Licença MIT.
