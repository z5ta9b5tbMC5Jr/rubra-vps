<div align="center">

<img src="public/rubra-icon.png" width="112" alt="">

# Rubra VPS

**Your VPS, connected to Codex, Claude, Cursor, VS Code, Gemini and OpenCode. Enter the IP, user and password, and Rubra does the rest.**

[![CI](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml/badge.svg)](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-a30d31)](LICENSE)

[Português](README.md) · **English**

</div>

![Machines screen with CPU, memory, disk and AI permission for each VPS](docs/images/machines-en.png)

Rubra VPS is a desktop app for people who code with AI and need the assistant to reach a server. It sets up the SSH key, keeps the credentials encrypted on your computer and offers the VPS to the assistants over [MCP](https://modelcontextprotocol.io). You can then ask:

> Deploy this project to my production VPS.

## Features

- **Automatic SSH:** Rubra signs in once with the password, installs a dedicated key on the VPS and tests the access.
- **Per-machine permission:** no access, read only, with your approval or full access, changeable at any time.
- **Command approval:** see what the AI wants to run, and approve or deny it first.
- **History with undo:** check what each assistant did and put back a configuration file the AI changed with one click.
- **Protected credentials:** data is encrypted on your computer, and the MCP tools never return the password or the key.
- **Live metrics:** CPU, memory, disk and uptime for each VPS.
- **Machine page:** containers, services, PM2 apps, sites and ports, with live logs and a restart button.
- **Command on several machines:** run the same command, such as an `apt upgrade`, on every VPS at once and see each result.
- **Built-in terminal:** open an SSH session with one click, without typing the password.
- **Files:** browse, edit, upload and download files on the VPS without another program.
- **Alerts:** a Windows notification when the disk fills up, memory runs out, a machine goes down or a container or service stops.
- **Password login switch:** with one click, only authorized keys can sign in. Rubra checks its own key first and undoes the change if anything goes wrong.
- **Automatic registration:** the app finds Codex, Claude Code, Claude Desktop, Cursor, VS Code, Gemini CLI and OpenCode and registers itself in them.
- **Updates from the app:** new versions download on their own and install when you choose.
- **English and Portuguese:** the language follows Windows and can be changed in the sidebar.

![Machine page with containers, their states and the buttons for logs and restart](docs/images/machine-en.png)

![Approval request showing the command the assistant wants to run](docs/images/approval-en.png)

## Installation

Requires 64-bit Windows 10 or 11.

1. Download `Rubra-VPS-Setup-<version>-x64.exe` from [Releases](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/releases).
2. Run the installer. It is not digitally signed yet, so SmartScreen may show a warning. See how to [verify the file](docs/en/troubleshooting.md#windows-warns-about-the-installer).
3. Open Rubra, click **Add VPS** and enter the details your provider sent you.
4. Close and reopen your assistant, then make your request using the machine's name.

## Before granting full access

With **full access**, the assistant can run any command the registered user can, including deleting data. Keep backups, prefer a dedicated user, and use the **Approve** permission when you want to check each command. Read [Security](docs/en/security.md).

## Documentation

| Guide | Contents |
|---|---|
| [Usage](docs/en/usage.md) | Adding machines, permissions, machine page, terminal and updates |
| [MCP tools](docs/en/mcp-tools.md) | What assistants can call, and with which parameters |
| [Security](docs/en/security.md) | What is encrypted, what is trusted and the limits |
| [Troubleshooting](docs/en/troubleshooting.md) | Error messages and how to fix them |
| [Development](docs/en/development.md) | Architecture, tests, installer and releases |

To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md). Changes in each version are listed in [CHANGELOG.md](CHANGELOG.md).

## Author and license

Created by **Bypass-dev** ([@z5ta9b5tbMC5Jr](https://github.com/z5ta9b5tbMC5Jr)).

Released under the [MIT License](LICENSE): you may use, modify and redistribute it, including commercially, as long as you keep the copyright notice. The software comes with no warranty. Third-party components keep their own licenses, which ship with the installer.

This is an independent project, not affiliated with OpenAI, Anthropic, Cursor, Microsoft, GitHub or Google.
