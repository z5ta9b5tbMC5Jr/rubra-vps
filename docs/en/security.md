# Security

[Português](../pt-BR/seguranca.md) · [Back to start](../../README.en.md)

To report a vulnerability, follow [SECURITY.md](../../SECURITY.md).

## What is stored

The name, address, port, user, password, private key, server identity and permission are encrypted in `profiles.sqlite3`, in the application data folder. The history and the copies of files the AI changed, used by **Undo change**, live in the same database and are encrypted too. A copy is deleted when its record leaves the history.

- **Windows:** uses DPAPI. The database opens only in the Windows account that created it.
- **macOS and Linux, from source:** uses AES-256-GCM. The key is stored in `master.key`, in the same folder and readable only by its owner. Anyone who copies the whole folder can open the data.

The interface and the MCP tools never get the saved password or key back. The app has no telemetry. Whatever the assistant queries goes to its AI provider, like any conversation.

The history is in the same database, also encrypted. Before storing a command, Rubra hides the machine's password and the common formats of passwords, tokens and keys. A secret in an unusual format may remain, so avoid putting them in requests. While a request waits for approval, its full text is stored, encrypted, because that is what will run.

## What encryption does not prevent

A program running in your account can ask the system to open the same data. That includes an assistant with unrestricted access to your local terminal. Rubra's permissions limit the use **of the MCP tools**. They do not isolate the computer. That same program could answer an approval request or change the history, so these help you follow the assistant, not contain a malicious program.

The assistant name in a request is whatever the assistant reports.

## Machine page, files and terminal

The machine page, files and the terminal are only for you. They do not depend on the permission you gave the AI, and no MCP tool gives access to them.

To list the sites, Rubra reads the web servers' configuration on the VPS. Only addresses and destinations reach the interface. Logs may contain sensitive data: they are shown on screen and not saved.

In files, local paths only come from the Windows dialogs, never from the page. Uploads first go to a private temporary file of the user in `/tmp`, and only then does `sudo` copy them to the destination, so the password and the content never share the same input.

Alerts only read the VPS: memory, disk, `docker ps` and failed services.

## Updates

The app checks this repository's GitHub Releases over HTTPS. Before installing, it checks the file against the SHA-512 hash published with it. Since the installer is not digitally signed yet, that check relies on the security of the GitHub account and repository. Installation starts only when you click **Update now**.

## Full access

An assistant with full access has the same power as the registered user on the VPS, and with `sudo` it may have root's. Text that it reads, such as logs, pages and files, may contain malicious instructions. Recommendations:

- keep backups outside the VPS;
- leave tool confirmation enabled in the assistant;
- use **Read** or **Approve** day to day and grant **Full** when needed;
- register a dedicated user with only the permissions it needs.

## Server identity

On the first connection, Rubra trusts the identity presented by the server, before sending the password, and remembers it. Someone intercepting that particular connection could receive the password. On an untrusted network, wait before adding the machine.

Afterwards, compare the identity shown under **Edit machine** with the one in your provider's console. On the VPS, you can list it with:

```sh
for key in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$key"; done
```

If the identity changes, Rubra blocks the connection.

## What changes on the VPS

Rubra adds one line to `~/.ssh/authorized_keys` and adjusts the permissions of the `.ssh` folder. It does not install programs.

`sshd_config` only changes if you ask for it in **Security > Turn off password login**. Rubra then writes only `/etc/ssh/sshd_config.d/00-rubra.conf`, tests it with `sshd -t`, reloads SSH and checks with a new connection that its key still gets in. If anything fails, it deletes the file. Deleting that file and reloading SSH undoes everything.

The `sudo` password travels through the standard input of the encrypted connection and does not appear in the process list.

---

Rubra VPS, by Bypass-dev. MIT License.
