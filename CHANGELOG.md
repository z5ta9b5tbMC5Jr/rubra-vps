# Changelog

## [0.11.0]

### Português

- **Comando em várias máquinas:** novo botão **Comando em várias** na página Máquinas. Escolha as máquinas, digite o comando (ou use **Atualizar pacotes (apt)**), confirme e veja o resultado de cada uma. Roda até 4 por vez, com sudo opcional, e cada execução entra no histórico.

### English

- **Command on several machines:** a new **Run on several** button on the Machines page. Pick the machines, type the command (or use **Update packages (apt)**), confirm and see each result. It runs up to 4 at a time, with optional sudo, and each run goes into the history.

## [0.10.0]

### Português

- **Desfazer alterações da IA:** nova ferramenta `editar_arquivo` para os assistentes mudarem arquivos de texto. O Rubra guarda a versão anterior, cifrada, e o histórico ganha o botão **Desfazer alteração**. Ele só desfaz se o arquivo não mudou de novo depois.
- **Apps do PM2:** nova aba na página da máquina com cada app do PM2, de qualquer usuário, com estado, memória, reinícios, logs em tempo real e botão de reiniciar.

### English

- **Undo AI changes:** a new `editar_arquivo` tool lets assistants change text files. Rubra keeps the previous version, encrypted, and the history gets an **Undo change** button. It only undoes if the file has not changed again since.
- **PM2 apps:** a new tab on the machine page with each PM2 app, for any user, with state, memory, restarts, live logs and a restart button.

## [0.9.1]

### Português

- **Atualizar não derruba mais os assistentes:** o servidor MCP agora roda de uma cópia por versão em `%LOCALAPPDATA%\rubra-vps\runtime`, fora da pasta de instalação. Assistentes abertos continuam conectados durante a atualização e passam a usar a versão nova quando forem reabertos. Cópias antigas são apagadas quando nada as usa.
- **Aviso antes de atualizar:** se algum assistente ainda roda da pasta de instalação, o Rubra avisa quantos vão perder a conexão e pede confirmação.

Nesta primeira atualização para a 0.9.1, os assistentes abertos ainda usam os arquivos antigos: feche e abra cada um depois de atualizar.

### English

- **Updating no longer drops assistants:** the MCP server now runs from a per-version copy in `%LOCALAPPDATA%\rubra-vps\runtime`, outside the install folder. Open assistants stay connected during the update and use the new version once reopened. Old copies are deleted when nothing uses them.
- **Warning before updating:** if an assistant still runs from the install folder, Rubra says how many will lose the connection and asks for confirmation.

On this first update to 0.9.1, open assistants still use the old files: close and reopen each one after updating.

## [0.9.0]

### Português

- **Alertas:** com o Rubra aberto, mesmo minimizado, você recebe um aviso do Windows quando o disco passa de 90%, a memória acaba, uma máquina para de responder ou um contêiner ou serviço para. O sino na barra lateral liga e desliga.
- **Arquivos:** nova aba na página da máquina para navegar, editar, criar, renomear, apagar, enviar e baixar arquivos. Usa o `sudo` quando a senha está salva.
- **Segurança:** nova aba que mostra a chave exclusiva do Rubra e desativa ou reativa o login por senha do SSH. O Rubra testa a configuração, confere que a chave dele continua entrando e desfaz a mudança se algo falhar.

O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

- **Alerts:** while Rubra is open, even minimized, Windows notifies you when the disk passes 90%, memory runs out, a machine stops responding or a container or service stops. The bell in the sidebar turns them on and off.
- **Files:** a new tab on the machine page to browse, edit, create, rename, delete, upload and download files. It uses `sudo` when the password is saved.
- **Security:** a new tab that shows Rubra's own key and turns SSH password login off or back on. Rubra tests the configuration, checks that its key still gets in and undoes the change if anything fails.

The installer is for Windows x64 and is not digitally signed yet.

## [0.8.0]

### Português

- **OpenCode:** o Rubra também se registra no OpenCode, na configuração global em `~/.config/opencode`. Depois de atualizar, feche e abra o OpenCode.

O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

- **OpenCode:** Rubra also registers itself in OpenCode, in the global configuration under `~/.config/opencode`. After updating, close and reopen OpenCode.

The installer is for Windows x64 and is not digitally signed yet.

## [0.7.0]

### Português

- **Página da máquina:** clique no cartão para ver contêineres, serviços, sites e portas, atualizados sozinhos.
- **Logs e reinício:** acompanhe em tempo real os logs de um contêiner ou serviço e reinicie-o com um botão.
- **Terminal integrado:** abra um SSH com um clique, sem digitar a senha. A sessão continua aberta enquanto você usa outras páginas do Rubra.
- O Rubra não repete mais sozinho a conexão de métricas quando a VPS recusa a chave ou muda de identidade.

Quem usa a 0.5.0 ou mais recente recebe esta versão pelo app. O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

- **Machine page:** click the card to see containers, services, sites and ports, which refresh by themselves.
- **Logs and restart:** follow the logs of a container or service live and restart it with a button.
- **Built-in terminal:** open an SSH session with one click, without typing the password. It stays open while you use other Rubra pages.
- Rubra no longer repeats the metrics connection by itself when the VPS refuses the key or its identity changes.

Users of 0.5.0 or later get this version through the app. The installer is for Windows x64 and is not digitally signed yet.

## [0.6.0]

### Português

- **Mais assistentes:** o Rubra também se registra no Cursor, no VS Code (GitHub Copilot, no editor e na CLI) e no Gemini CLI.
- Assistentes não instalados ficam no fim da lista.
- O registro mantém os comentários nos arquivos de configuração em JSON.
- Corrige o ícone do Electron na barra de tarefas em computadores que também executaram o Rubra pelo código-fonte.

O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

- **More assistants:** Rubra also registers itself in Cursor, VS Code (GitHub Copilot, in the editor and the CLI) and Gemini CLI.
- Assistants that are not installed go to the end of the list.
- Registration keeps the comments in JSON configuration files.
- Fixes the Electron icon in the taskbar on computers that also ran Rubra from source.

The installer is for Windows x64 and is not digitally signed yet.

## [0.5.0]

### Português

- **Histórico:** lista cada comando e envio pedido pelos assistentes, com máquina, horário e resultado. Fica cifrado no computador e oculta as senhas e os tokens reconhecidos.
- **Nova permissão Aprovar:** cada comando ou envio espera a sua resposta no Rubra. Dá para aprovar um pedido só ou liberar a máquina por 15 minutos.
- **Atualização pelo próprio app:** o Rubra baixa as novas versões e mostra o botão **Atualizar agora**.
- **Interface em inglês:** o idioma segue o do Windows e pode ser trocado na barra lateral.

Quem usa a 0.4.0 precisa instalar esta versão manualmente. As próximas chegam pelo app.

O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

- **History:** lists every command and upload requested by assistants, with the machine, time and result. It is encrypted on the computer and hides the passwords and tokens it recognizes.
- **New Approve permission:** each command or upload waits for your answer in Rubra. You can approve a single request or allow the machine for 15 minutes.
- **Updates from the app:** Rubra downloads new versions and shows an **Update now** button.
- **English interface:** the language follows Windows and can be changed in the sidebar.

Users of 0.4.0 need to install this version manually. Later ones arrive through the app.

The installer is for Windows x64 and is not digitally signed yet.

## [0.4.0]

### Português

Primeira versão pública.

- Configuração automática do SSH a partir de IP, usuário e senha ou arquivo de chave.
- Credenciais e cadastros cifrados no computador.
- Permissão por máquina: sem acesso, consultas ou total.
- Ferramentas MCP para consultar recursos, executar comandos e enviar arquivos.
- Registro automático em Codex, Claude Code e Claude Desktop.
- Interface e abertura novas, com métricas de cada VPS em tempo real.

O instalador é para Windows x64 e ainda não tem assinatura digital.

### English

First public version.

- Automatic SSH setup from an IP, user and password or key file.
- Credentials and records encrypted on the computer.
- Per-machine permission: no access, queries or full.
- MCP tools to query resources, run commands and upload files.
- Automatic registration in Codex, Claude Code and Claude Desktop.
- New interface and opening, with live metrics for each VPS.

The installer is for Windows x64 and is not digitally signed yet.
