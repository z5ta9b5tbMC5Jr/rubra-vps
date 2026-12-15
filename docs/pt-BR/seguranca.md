# Segurança

[English](../en/security.md) · [Voltar ao início](../../README.md)

Para relatar uma vulnerabilidade, siga o [SECURITY.md](../../SECURITY.md).

## O que fica salvo

Nome, endereço, porta, usuário, senha, chave privada, identidade do servidor e permissão ficam cifrados em `profiles.sqlite3`, na pasta de dados do aplicativo.

- **Windows:** usa o DPAPI. O banco só abre na mesma conta do Windows que o criou.
- **macOS e Linux, pelo código-fonte:** usa AES-256-GCM. A chave fica em `master.key`, na mesma pasta e legível só pelo dono. Quem copiar a pasta inteira consegue abrir os dados.

A interface e as ferramentas MCP nunca recebem de volta a senha ou a chave salvas. O app não usa telemetria. O que o assistente consulta segue para o provedor de IA dele, como qualquer conversa.

## O que a cifra não impede

Um programa executado na sua conta pode pedir ao sistema para abrir os mesmos dados. Isso inclui um assistente com acesso livre ao terminal local. As permissões do Rubra limitam o uso **das ferramentas MCP**. Elas não isolam o computador.

## Acesso total

Um assistente com acesso total tem o mesmo poder do usuário cadastrado na VPS, e com `sudo` pode ter o do root. Textos lidos por ele, como logs, páginas e arquivos, podem conter instruções maliciosas. Recomendações:

- mantenha backups fora da VPS;
- deixe ativa a confirmação de ferramentas no assistente;
- use **Consultas** no dia a dia e libere **Total** quando precisar;
- cadastre um usuário dedicado, com só as permissões necessárias.

## Identidade do servidor

Na primeira conexão, o Rubra confia na identidade apresentada pelo servidor, antes de enviar a senha, e a memoriza. Se alguém interceptar justamente essa conexão, poderá receber a senha. Em rede não confiável, espere para cadastrar.

Depois, compare a identidade exibida em **Editar máquina** com a do console do provedor. Na VPS, ela aparece com:

```sh
for key in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$key"; done
```

Se a identidade mudar, o Rubra bloqueia a conexão.

## O que muda na VPS

O Rubra adiciona uma linha a `~/.ssh/authorized_keys` e ajusta as permissões da pasta `.ssh`. Ele não altera o `sshd_config`, não desativa o login por senha e não instala programas.

A senha do `sudo` segue pela entrada padrão da conexão cifrada e não aparece na lista de processos.

---

Rubra VPS, por Bypass-dev. Licença MIT.
