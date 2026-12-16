<div align="center">

<img src="public/rubra-icon.png" width="112" alt="">

# Rubra VPS

**Your VPS, connected to Codex and Claude. Enter the IP, user and password, and Rubra does the rest.**

[![CI](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml/badge.svg)](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-a30d31)](LICENSE)

[Português](README.md) · **English**

</div>

![Machines screen with CPU, memory, disk and AI permission for each VPS](docs/images/machines.png)

Rubra VPS is a desktop app for people who code with AI and need the assistant to reach a server. It sets up the SSH key, keeps the credentials encrypted on your computer and offers the VPS to the assistants over [MCP](https://modelcontextprotocol.io). You can then ask:

> Deploy this project to my production VPS.

The interface is currently in Brazilian Portuguese. This documentation gives the Portuguese label next to its translation.

## Features

- **Automatic SSH:** Rubra signs in once with the password, installs a dedicated key on the VPS and tests the access.
- **Per-machine permission:** no access, queries only or full access, changeable at any time.
- **Protected credentials:** data is encrypted on your computer, and the MCP tools never return the password or the key.
- **Live metrics:** CPU, memory, disk and uptime for each VPS.
- **Automatic registration:** the app finds Codex, Claude Code and Claude Desktop and registers itself in them.

## Installation

Requires 64-bit Windows 10 or 11.

1. Download `Rubra-VPS-Setup-<version>-x64.exe` from [Releases](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/releases).
2. Run the installer. It is not digitally signed yet, so SmartScreen may show a warning. See how to [verify the file](docs/en/troubleshooting.md#windows-warns-about-the-installer).
3. Open Rubra, click **Adicionar VPS** (Add VPS) and enter the details your provider sent you.
4. Close and reopen Codex or Claude, then make your request using the machine's name.

## Before granting full access

With **full access**, the assistant can run any command the registered user can, including deleting data. Keep backups, review the calls in your assistant and prefer a dedicated user. Read [Security](docs/en/security.md).

## Documentation

| Guide | Contents |
|---|---|
| [Usage](docs/en/usage.md) | Adding machines, permissions, metrics and removal |
| [MCP tools](docs/en/mcp-tools.md) | What assistants can call, and with which parameters |
| [Security](docs/en/security.md) | What is encrypted, what is trusted and the limits |
| [Troubleshooting](docs/en/troubleshooting.md) | Error messages and how to fix them |
| [Development](docs/en/development.md) | Architecture, tests, installer and releases |

To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md). Changes in each version are listed in [CHANGELOG.md](CHANGELOG.md).

## Author and license

Created by **Bypass-dev** ([@z5ta9b5tbMC5Jr](https://github.com/z5ta9b5tbMC5Jr)).

Released under the [MIT License](LICENSE): you may use, modify and redistribute it, including commercially, as long as you keep the copyright notice. The software comes with no warranty. Third-party components keep their own licenses, which ship with the installer.

This is an independent project, not affiliated with OpenAI or Anthropic.
