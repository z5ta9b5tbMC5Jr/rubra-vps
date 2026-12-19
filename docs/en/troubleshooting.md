# Troubleshooting

[Português](../pt-BR/solucao-de-problemas.md) · [Back to start](../../README.en.md)

## Connection

| Message | What to do |
|---|---|
| A VPS recusou o usuário ou a senha (user or password refused) | Check the details. Some providers block passwords for `root`: use another user or the key file |
| A VPS não respondeu (no response) | Check the IP, the port, the provider's firewall and whether the machine is on |
| A VPS recusou a conexão nessa porta (connection refused) | The address responded, but SSH is not on that port. Confirm the port in your provider's panel |
| Endereço não encontrado (address not found) | Check the domain or use the IP |
| A identidade desta VPS mudou (identity changed) | If you reinstalled the server, remove the machine and add it again. Otherwise, stop and contact your provider |
| A VPS exige a troca da senha no primeiro acesso (password change required) | Sign in once through the provider's console, change the password and use the new one |
| A VPS não aceitou a chave (key not accepted) | The key was deleted from the VPS. Edit the machine and enter the password to reinstall it |
| A chave foi instalada, mas a VPS não aceita login por chave (key login disabled) | Set `PubkeyAuthentication yes` in `sshd_config` and restart SSH |
| O arquivo escolhido não é uma chave privada SSH (not an SSH private key) | Use an OpenSSH or PEM key. PuTTY `.ppk` files must be converted in PuTTYgen |
| O Windows não conseguiu abrir os dados protegidos (protected data could not be opened) | The database came from another account or computer. Add the machines again |

## Assistants

| Status | What to do |
|---|---|
| Not installed | Install the assistant and click **Check** |
| Registrado agora (just registered) | Quit the assistant completely and open it again |
| Different configuration | A customized `rubra-vps` entry, or one from another program, already exists. Click **Replace** to use Rubra's configuration. Entries from another Rubra installation are updated automatically |
| Desativado no assistente (disabled in the assistant) | Enable `rubra-vps` in the assistant's settings |
| Falhou (failed) | Check that the assistant's configuration file is valid and that you can write to it |

**The assistant does not see the machine:** its permission must be **Consultas** (Queries) or **Total** (Full), and its setup must be complete.

**The assistant lost Rubra after an update** (for example, "MCP server process exited with code 255" in OpenCode): close the assistant completely, background processes included, and open it again. From 0.9.1 on this no longer happens, because assistants run from a copy the update never touches.

**The command reaches the time limit:** ask the assistant to run the task in the background and follow its log. The MCP client may also have its own limit.

## Alerts, files and security

**No alerts arrive:** Rubra has to be open, even minimized, and the bell in the sidebar has to be on. Also check that Windows notifications are allowed for Rubra VPS in Settings > System > Notifications.

**An old problem did not trigger an alert:** this is on purpose. Whatever was already wrong when Rubra opened stays quiet, and only changes after that trigger alerts.

**Files says "no administrator access":** save the user's password in the machine settings so Rubra can use `sudo`.

**A file does not open in the editor:** the editor only opens text up to 1 MB. Download other files.

**I turned off password login and need it back:** open **Security** and click **Turn password login back on**. Without Rubra, sign in through your provider's web console, delete `/etc/ssh/sshd_config.d/00-rubra.conf` and run `systemctl reload ssh`.

## Windows warns about the installer

The installer is not digitally signed yet. Before running it, check that the file is the one built by GitHub Actions:

```powershell
Get-FileHash .\Rubra-VPS-Setup-<version>-x64.exe -Algorithm SHA256
```

Compare the result with `SHA256SUMS.txt` in the same release. With the [GitHub CLI](https://cli.github.com), you can also verify its origin:

```powershell
gh attestation verify .\Rubra-VPS-Setup-<version>-x64.exe --repo z5ta9b5tbMC5Jr/rubra-vps
```

If everything matches, click **More info** and then **Run anyway**.

## Still stuck?

[Open an issue](https://github.com/z5ta9b5tbMC5Jr/rubra-vps/issues) with the Rubra version, the VPS operating system and the error message. Do not include passwords, keys or IP addresses.

---

Rubra VPS, by Bypass-dev. MIT License.
