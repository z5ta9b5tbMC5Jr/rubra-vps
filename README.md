<div align="center">

<img src="public/rubra-icon.png" width="112" alt="">

# Rubra VPS

**Sua VPS conectada ao Codex, Claude, Cursor, VS Code, Gemini e OpenCode. Você informa IP, usuário e senha, e o Rubra faz o resto.**

[![CI](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml/badge.svg)](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-a30d31)](LICENSE)

**Português** · [English](README.en.md)

</div>

![Tela de máquinas com CPU, memória, disco e permissão da IA em cada VPS](docs/images/machines.png)

O Rubra VPS é um aplicativo desktop para quem programa com IA e precisa que o assistente acesse um servidor. Ele configura a chave SSH, guarda as credenciais cifradas no seu computador e oferece a VPS aos assistentes por [MCP](https://modelcontextprotocol.io). Com isso, você pode pedir:

> Faça o deploy deste projeto na minha VPS de produção.

## Recursos

- **SSH automático:** o Rubra entra uma vez com a senha, instala uma chave exclusiva na VPS e testa o acesso.
- **Permissão por máquina:** sem acesso, só consultas, com a sua aprovação ou acesso total, alterável a qualquer momento.
- **Aprovação de comandos:** veja o que a IA quer executar e aprove ou recuse antes.
- **Histórico com desfazer:** consulte o que cada assistente fez e volte um arquivo de configuração alterado pela IA com um clique.
- **Credenciais protegidas:** os dados ficam cifrados no seu computador, e as ferramentas MCP nunca devolvem a senha ou a chave.
- **Métricas em tempo real:** CPU, memória, disco e tempo no ar de cada VPS.
- **Página da máquina:** contêineres, serviços, apps do PM2, sites e portas, com logs em tempo real e botão de reiniciar.
- **Comando em várias máquinas:** rode o mesmo comando, como um `apt upgrade`, em todas as VPS de uma vez e veja o resultado de cada uma.
- **Terminal integrado:** abra um SSH com um clique, sem digitar a senha.
- **Arquivos:** navegue, edite, envie e baixe arquivos da VPS sem outro programa.
- **Alertas:** aviso do Windows quando o disco enche, a memória acaba, uma máquina cai ou um contêiner ou serviço para.
- **Login por senha desativável:** com um clique, só entra quem tem uma chave autorizada. O Rubra confere a própria chave antes e desfaz se algo der errado.
- **Registro automático:** o app encontra Codex, Claude Code, Claude Desktop, Cursor, VS Code, Gemini CLI e OpenCode e se registra neles.
- **Atualização pelo app:** as novas versões são baixadas sozinhas e instaladas quando você quiser.
- **Português e inglês:** o idioma segue o do Windows e pode ser trocado na barra lateral.

![Página da máquina com os contêineres, os estados e os botões de logs e de reiniciar](docs/images/machine.png)

![Pedido de aprovação mostrando o comando que o assistente quer executar](docs/images/approval.png)

## Instalação

Requer Windows 10 ou 11 de 64 bits.

1. Baixe `Rubra-VPS-Setup-<versão>-x64.exe` em [Releases](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/releases).
2. Execute o instalador. Ele ainda não tem assinatura digital, então o SmartScreen pode exibir um aviso. Veja como [conferir o arquivo](docs/pt-BR/solucao-de-problemas.md#o-windows-alerta-sobre-o-instalador).
3. Abra o Rubra, clique em **Adicionar VPS** e informe os dados que o provedor enviou.
4. Feche e abra o seu assistente e faça o pedido usando o nome da máquina.

## Antes de liberar o acesso total

Com **acesso total**, o assistente pode executar qualquer comando do usuário cadastrado, inclusive apagar dados. Mantenha backups, prefira um usuário dedicado e use a permissão **Aprovar** quando quiser conferir cada comando. Leia [Segurança](docs/pt-BR/seguranca.md).

## Documentação

| Guia | Conteúdo |
|---|---|
| [Como usar](docs/pt-BR/como-usar.md) | Cadastro, permissões, página da máquina, terminal e atualização |
| [Ferramentas MCP](docs/pt-BR/ferramentas-mcp.md) | O que os assistentes podem chamar e com quais parâmetros |
| [Segurança](docs/pt-BR/seguranca.md) | O que é cifrado, o que é confiado e os limites |
| [Solução de problemas](docs/pt-BR/solucao-de-problemas.md) | Mensagens de erro e como resolver |
| [Desenvolvimento](docs/pt-BR/desenvolvimento.md) | Arquitetura, testes, instalador e releases |

Para contribuir, leia o [CONTRIBUTING.md](CONTRIBUTING.md). As mudanças de cada versão estão no [CHANGELOG.md](CHANGELOG.md).

## Autor e licença

Criado por **Bypass-dev** ([@z5ta9b5tbMC5Jr](https://github.com/z5ta9b5tbMC5Jr)).

Distribuído sob a [licença MIT](LICENSE): você pode usar, modificar e redistribuir, inclusive comercialmente, mantendo o aviso de direitos autorais. O software é fornecido sem garantias. Os componentes de terceiros mantêm as próprias licenças, incluídas no instalador.

Projeto independente, sem vínculo com a OpenAI, a Anthropic, a Cursor, a Microsoft, o GitHub ou o Google.
