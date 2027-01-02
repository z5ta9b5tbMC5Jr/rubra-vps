# Segurança

[English](../en/security.md) · [Voltar ao início](../../README.md)

Para relatar uma vulnerabilidade, siga o [SECURITY.md](../../SECURITY.md).

## O que fica salvo

Nome, endereço, porta, usuário, senha, chave privada, identidade do servidor e permissão ficam cifrados em `profiles.sqlite3`, na pasta de dados do aplicativo. O histórico e as cópias dos arquivos alterados pela IA, usadas por **Desfazer alteração**, ficam no mesmo banco e também cifrados. Uma cópia é apagada quando o registro dela sai do histórico.

- **Windows:** usa o DPAPI. O banco só abre na mesma conta do Windows que o criou.
- **macOS e Linux, pelo código-fonte:** usa AES-256-GCM. A chave fica em `master.key`, na mesma pasta e legível só pelo dono. Quem copiar a pasta inteira consegue abrir os dados.

A interface e as ferramentas MCP nunca recebem de volta a senha ou a chave salvas. O app não usa telemetria. O que o assistente consulta segue para o provedor de IA dele, como qualquer conversa.

O histórico fica no mesmo banco, também cifrado. Antes de guardar um comando, o Rubra oculta a senha da máquina e os formatos comuns de senhas, tokens e chaves. Um segredo em formato incomum pode permanecer, então evite colocá-los nos pedidos. Enquanto um pedido espera aprovação, o texto completo fica salvo, cifrado, porque é ele que será executado.

## O que a cifra não impede

Um programa executado na sua conta pode pedir ao sistema para abrir os mesmos dados. Isso inclui um assistente com acesso livre ao terminal local. As permissões do Rubra limitam o uso **das ferramentas MCP**. Elas não isolam o computador. Esse mesmo programa poderia responder a um pedido de aprovação ou alterar o histórico, então eles servem para acompanhar o assistente, não para conter um programa malicioso.

O nome do assistente em um pedido é o que ele mesmo informa.

## Página da máquina, arquivos e terminal

A página da máquina, os arquivos e o terminal são só para você. Eles não dependem da permissão escolhida para a IA, e nenhuma ferramenta MCP dá acesso a eles.

Para listar os sites, o Rubra lê na VPS a configuração dos servidores web. Só os endereços e os destinos chegam à interface. Os logs podem conter dados sensíveis: eles aparecem na tela e não são salvos.

Nos arquivos, os caminhos locais vêm só das janelas do Windows, nunca da página. Os envios passam primeiro por um arquivo temporário privado do usuário em `/tmp`, e só depois o `sudo` os copia para o destino, então a senha e o conteúdo nunca dividem a mesma entrada.

Os alertas só leem a VPS: memória, disco, `docker ps` e os serviços com falha.

## Atualizações

O aplicativo consulta as Releases deste repositório no GitHub por HTTPS. Antes de instalar, confere o arquivo com o hash SHA-512 publicado junto dele. Como o instalador ainda não tem assinatura digital, essa conferência depende da segurança da conta e do repositório no GitHub. A instalação só começa quando você clica em **Atualizar agora**.

## Acesso total

Um assistente com acesso total tem o mesmo poder do usuário cadastrado na VPS, e com `sudo` pode ter o do root. Textos lidos por ele, como logs, páginas e arquivos, podem conter instruções maliciosas. Recomendações:

- mantenha backups fora da VPS;
- deixe ativa a confirmação de ferramentas no assistente;
- use **Consultas** ou **Aprovar** no dia a dia e libere **Total** quando precisar;
- cadastre um usuário dedicado, com só as permissões necessárias.

## Identidade do servidor

Na primeira conexão, o Rubra confia na identidade apresentada pelo servidor, antes de enviar a senha, e a memoriza. Se alguém interceptar justamente essa conexão, poderá receber a senha. Em rede não confiável, espere para cadastrar.

Depois, compare a identidade exibida em **Editar máquina** com a do console do provedor. Na VPS, ela aparece com:

```sh
for key in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$key"; done
```

Se a identidade mudar, o Rubra bloqueia a conexão.

## O que muda na VPS

O Rubra adiciona uma linha a `~/.ssh/authorized_keys` e ajusta as permissões da pasta `.ssh`. Ele não instala programas.

O `sshd_config` só muda se você pedir em **Segurança > Desativar login por senha**. Nesse caso, o Rubra grava apenas `/etc/ssh/sshd_config.d/00-rubra.conf`, testa com `sshd -t`, recarrega o SSH e confere com uma conexão nova que a chave dele continua entrando. Se algo falhar, ele apaga o arquivo. Apagar esse arquivo e recarregar o SSH desfaz tudo.

A senha do `sudo` segue pela entrada padrão da conexão cifrada e não aparece na lista de processos.

---

Rubra VPS, por Bypass-dev. Licença MIT.
