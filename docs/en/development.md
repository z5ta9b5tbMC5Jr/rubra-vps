# Development

[Português](../pt-BR/desenvolvimento.md) · [Back to start](../../README.en.md)

## Run from source

Requirements: Node.js 22.12 or later, Ruby 3.2 or later with Bundler, and a C compiler. On Windows, install RubyInstaller **with Devkit**.

```sh
bundle install
npm ci
npm start
```

In this mode, the app registers itself in the assistants only when you click **Check all**, and the configuration points to the project folder.

The official distribution is Windows only. The backend tests also run on Linux. macOS is not tested.

## Architecture

```mermaid
flowchart LR
  UI["React interface"] -- IPC --> Main["Electron"]
  Main -- "JSON over stdin" --> Ruby["Ruby backend"]
  AI["AI assistants"] -- MCP --> Ruby
  Ruby --> DB[("Encrypted SQLite")]
  Ruby -- SSH --> VPS["VPS"]
```

Each interface action starts a short-lived Ruby process. Metrics use a continuous process that runs while the window is visible. The machine page, the logs and each terminal also have their own process, which ends when they are closed. Alerts use a continuous process while the app is open, even minimized, with one light SSH session per machine. Another one follows the requests and the history while the app is open, and the lock it holds tells the MCP processes that someone is there to approve. Each assistant starts its own MCP process, which reads the permissions from the database on every call. In the installed app, that process runs from a copy of Ruby and the backend in `%LOCALAPPDATA%\rubra-vps\runtime\<version>`, which the installer never touches, so an update does not drop connected assistants. Old copies are deleted once no process uses them.

| Path | Responsibility |
|---|---|
| `src/` | Interface, opening and styles |
| `electron/main.cjs`, `preload.cjs` | Window, IPC and backend calls |
| `src/en.json` | English interface texts |
| `electron/integrations.cjs` | MCP registration in the assistants |
| `electron/runtime.cjs` | Per-version copy used by the assistants |
| `electron/updater.cjs` | Finding and installing new versions |
| `ruby/backend.rb` | Command line and MCP server |
| `ruby/machines.rb` | Records and migration from version 0.1 |
| `ruby/gateway.rb` | Permissions and approval of MCP requests |
| `ruby/history.rb` | History, secret redaction and request queue |
| `ruby/remote.rb` | Keys, connection, commands and uploads |
| `ruby/metrics.rb` | Live metrics |
| `ruby/explorer.rb`, `sites.rb` | Machine page: containers, services, sites, ports and logs |
| `ruby/terminal.rb` | Interactive terminal |
| `ruby/files.rb` | Files tab: list, edit, upload and download |
| `ruby/watchdog.rb` | Background alerts |
| `ruby/security.rb` | Turning SSH password login off and on |
| `ruby/vault.rb` | Data encryption |
| `ruby/stage_runtime.rb` | Ruby runtime bundled with the installer |

Rules to preserve:

- secrets do not return to the interface, go into process arguments or appear in MCP responses;
- the saved password and the remembered identity are never used with another address;
- MCP entries that are customized or belong to other programs are replaced only at the user's request.

## Tests

```sh
npm test
```

The tests start a disposable SSH server on `127.0.0.1` and exercise the real backend with temporary data. On Windows, they use `sh` from Git or the Devkit. If it is not found, set `RUBRA_TEST_SH`. To test another Ruby, set `RUBRA_TEST_RUBY`.

`test/update.cjs` installs one version, updates it to another and checks the result. It replaces the installed Rubra, so it only runs in CI.

## Translate the interface

Texts are in Portuguese in the code, inside `t('...')` or `msg('...')`, and the English version is in `src/en.json`. Backend error messages use the same file. The test fails if any text has no translation.

## Build the installer

On Windows x64:

```powershell
npm run release:win
```

The file is written to `release/`.

## Continuous integration and releases

| Workflow | When it runs | What it does |
|---|---|---|
| `ci.yml` | Pushes to `main` and pull requests | Tests on Windows and Linux and builds the installer |
| `installer.yml` | Called by the others, or manually | Builds the installer, tests it with the bundled Ruby and tests updating |
| `release.yml` | `v*` tags | Builds, attests the origin and publishes the release |

To publish a version:

1. Run `npm version <version> --no-git-tag-version` and update the version in `serverInfo`, in `ruby/backend.rb`.
2. Add a `## [<version>]` section to `CHANGELOG.md`. It becomes the release text.
3. Push the commit to `main` and wait for CI to pass.
4. Create and push the tag:

```sh
git tag v<version>
git push origin v<version>
```

The release includes `latest.yml` and the `.blockmap` file, which the app uses to update. Do not remove them.

Publishing stops if the tag, `package.json` and the changelog do not match.

---

Rubra VPS, by Bypass-dev. MIT License.
