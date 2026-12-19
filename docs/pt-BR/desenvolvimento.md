# Desenvolvimento

[English](../en/development.md) · [Voltar ao início](../../README.md)

## Executar pelo código-fonte

Requisitos: Node.js 22.12 ou mais recente, Ruby 3.2 ou mais recente com Bundler e um compilador C. No Windows, instale o RubyInstaller **com Devkit**.

```sh
bundle install
npm ci
npm start
```

Nesse modo, o registro nos assistentes só acontece quando você clica em **Verificar todos**, e a configuração aponta para a pasta do projeto.

A distribuição oficial é só para Windows. Os testes do backend também rodam no Linux. O macOS não é testado.

## Arquitetura

```mermaid
flowchart LR
  UI["Interface React"] -- IPC --> Main["Electron"]
  Main -- "JSON pela entrada padrão" --> Ruby["Backend Ruby"]
  AI["Assistentes de IA"] -- MCP --> Ruby
  Ruby --> DB[("SQLite cifrado")]
  Ruby -- SSH --> VPS["VPS"]
```

Cada ação da interface inicia um processo Ruby curto. As métricas usam um processo contínuo, ativo enquanto a janela está visível. A página da máquina, os logs e cada terminal também têm o próprio processo, que termina ao serem fechados. Os alertas usam um processo contínuo enquanto o app está aberto, mesmo minimizado, com uma sessão SSH leve por máquina. Outro acompanha os pedidos e o histórico enquanto o app está aberto, e a trava que ele mantém indica aos processos MCP que há alguém para aprovar. Cada assistente inicia o próprio processo MCP, que lê as permissões do banco a cada chamada. No app instalado, esse processo roda de uma cópia do Ruby e do backend em `%LOCALAPPDATA%\rubra-vps\runtime\<versão>`, que o instalador não toca: assim uma atualização não derruba os assistentes conectados. Cópias antigas são apagadas quando nenhum processo as usa mais.

| Caminho | Responsabilidade |
|---|---|
| `src/` | Interface, abertura e estilos |
| `electron/main.cjs`, `preload.cjs` | Janela, IPC e chamada do backend |
| `src/en.json` | Textos da interface em inglês |
| `electron/integrations.cjs` | Registro MCP nos assistentes |
| `electron/runtime.cjs` | Cópia por versão usada pelos assistentes |
| `electron/updater.cjs` | Busca e instalação de novas versões |
| `ruby/backend.rb` | Linha de comando e servidor MCP |
| `ruby/machines.rb` | Cadastros e migração da versão 0.1 |
| `ruby/gateway.rb` | Permissões e aprovação dos pedidos MCP |
| `ruby/history.rb` | Histórico, ocultação de segredos e fila de pedidos |
| `ruby/remote.rb` | Chaves, conexão, comandos e envios |
| `ruby/metrics.rb` | Métricas em tempo real |
| `ruby/explorer.rb`, `sites.rb` | Página da máquina: contêineres, serviços, sites, portas e logs |
| `ruby/terminal.rb` | Terminal interativo |
| `ruby/files.rb` | Aba Arquivos: listar, editar, enviar e baixar |
| `ruby/watchdog.rb` | Alertas em segundo plano |
| `ruby/security.rb` | Ligar e desligar o login por senha do SSH |
| `ruby/vault.rb` | Cifra dos dados |
| `ruby/stage_runtime.rb` | Ruby incluído no instalador |

Regras a preservar:

- segredos não voltam para a interface, não entram em argumentos de processo e não aparecem em respostas MCP;
- a senha salva e a identidade memorizada nunca são usadas em outro endereço;
- entradas MCP personalizadas ou de outros programas só são substituídas a pedido do usuário.

## Testes

```sh
npm test
```

Os testes iniciam um servidor SSH descartável em `127.0.0.1` e exercitam o backend real, com dados temporários. No Windows, usam o `sh` do Git ou do Devkit. Se ele não for encontrado, defina `RUBRA_TEST_SH`. Para testar outro Ruby, defina `RUBRA_TEST_RUBY`.

`test/update.cjs` instala uma versão, atualiza para outra e confere o resultado. Ele substitui o Rubra instalado, por isso só roda no CI.

## Traduzir a interface

Os textos ficam em português no código, dentro de `t('...')` ou `msg('...')`, e a versão em inglês fica em `src/en.json`. As mensagens de erro do backend usam o mesmo arquivo. O teste falha se algum texto não tiver tradução.

## Gerar o instalador

No Windows x64:

```powershell
npm run release:win
```

O arquivo aparece em `release/`.

## Integração contínua e releases

| Workflow | Quando roda | O que faz |
|---|---|---|
| `ci.yml` | Push na `main` e pull requests | Testa no Windows e no Linux e gera o instalador |
| `installer.yml` | Chamado pelos outros ou manualmente | Gera o instalador, testa com o Ruby incluído e testa a atualização |
| `release.yml` | Tag `v*` | Gera, atesta a origem e publica a release |

Para publicar uma versão:

1. Rode `npm version <versão> --no-git-tag-version` e atualize a versão em `serverInfo`, no `ruby/backend.rb`.
2. Adicione a seção `## [<versão>]` ao `CHANGELOG.md`. Ela vira o texto da release.
3. Envie o commit para a `main` e espere o CI passar.
4. Crie e envie a tag:

```sh
git tag v<versão>
git push origin v<versão>
```

A release inclui `latest.yml` e o arquivo `.blockmap`, usados pela atualização do app. Não os remova.

A publicação para se a tag, o `package.json` e o changelog não combinarem.

---

Rubra VPS, por Bypass-dev. Licença MIT.
