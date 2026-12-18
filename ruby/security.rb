# Rubra VPS: Turns SSH password logins off and on, keeping Rubra's own key working.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Changes only a file of its own in sshd_config.d, so removing that file undoes everything.
class Security
  SSH_DIRECTORY = ENV.fetch('RUBRA_TEST_SSH_DIRECTORY', '/etc/ssh').freeze
  FILE = "#{SSH_DIRECTORY}/sshd_config.d/00-rubra.conf".freeze
  # sshd keeps the first value it reads, and files in sshd_config.d are read in name order.
  CONTENT = "# Rubra VPS: login por senha desativado pelo aplicativo. Apague este arquivo para reativar.\n" \
            "PasswordAuthentication no\nKbdInteractiveAuthentication no\n".freeze
  SSHD = 'S=$(command -v sshd || echo /usr/sbin/sshd)'.freeze
  RELOAD = '{ systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || ' \
           'service ssh reload 2>/dev/null || service sshd reload 2>/dev/null; }'.freeze

  def initialize(machine)
    @machine = machine
  end

  def status
    Remote.with_key(@machine) { |session| read(session) }
  end

  def password_login(enabled)
    Remote.with_key(@machine) do |session|
      current = read(session)
      raise OperationError, 'Salve a senha do usuário no cadastro para o Rubra usar o sudo nesta máquina.' if current[:limited]
      return current if current[:password] == enabled

      enabled ? enable(session) : disable(session, current)
      read(session)
    end
  end

  private

  def disable(session, current)
    unless current[:supported]
      raise OperationError, 'O SSH desta VPS não lê a pasta sshd_config.d. Desative o login por senha no sshd_config manualmente.'
    end

    file = Shellwords.escape(FILE)
    result = root(session, "umask 022; printf '%s' #{Shellwords.escape(CONTENT)} > #{file} || exit 1; " \
                           "#{SSHD}; \"$S\" -t || { rm -f #{file}; exit 4; }; #{RELOAD} || { rm -f #{file}; exit 5; }")
    raise OperationError, 'O SSH recusou a configuração e nada foi alterado.' if result['exit_code'] == 4
    raise OperationError, 'Não foi possível recarregar o SSH, e nada foi alterado.' if result['exit_code'] == 5
    raise OperationError, 'Não foi possível gravar a configuração do SSH.' unless result['exit_code'] == 0

    if read(session)[:password]
      undo(session)
      raise OperationError, 'Outra regra do SSH desta VPS mantém o login por senha, então nada foi alterado.'
    end
    # The session in use survives a reload. A new one proves that the key still opens the door.
    begin
      Remote.with_key(@machine) { |check| Remote.run(check, 'true', timeout: 15) }
    rescue OperationError
      undo(session)
      raise OperationError, 'A VPS deixou de aceitar a chave do Rubra, então o login por senha foi mantido.'
    end
  end

  def enable(session)
    undo(session)
    return unless read(session)[:password] == false

    raise OperationError, 'O Rubra removeu a regra dele, mas outra configuração do SSH continua bloqueando o login por senha.'
  end

  def undo(session)
    root(session, "rm -f #{Shellwords.escape(FILE)} && #{RELOAD}")
  end

  # Asks sshd what it would do for this user, which already counts every file and Match block.
  def read(session)
    script = "#{SSHD}; echo rubra:effective; \"$S\" -T -C user=#{Shellwords.escape(@machine['user'])},host=rubra,addr=203.0.113.1 2>/dev/null; " \
             "echo rubra:managed; [ -f #{Shellwords.escape(FILE)} ] && echo yes; " \
             "echo rubra:supported; grep -qiE '^[[:space:]]*Include[[:space:]]+(#{Regexp.escape(SSH_DIRECTORY)}/)?sshd_config\\.d/\\*\\.conf' " \
             "#{Shellwords.escape("#{SSH_DIRECTORY}/sshd_config")} && echo yes; true"
    command, input, limited = Remote.privileged(session, @machine, script)
    output = Remote.run(session, command, timeout: 20, input: input)['stdout']
    parts = output.split(/^rubra:(\w+)\n/).drop(1).each_slice(2).to_h { |name, body| [name, body.to_s] }
    settings = parts['effective'].to_s.lines.to_h { |line| line.downcase.split(' ', 2).then { |name, value| [name, value.to_s.strip] } }
    known = settings.key?('passwordauthentication')
    password = settings['passwordauthentication'] == 'yes' ||
               (settings['kbdinteractiveauthentication'] || settings['challengeresponseauthentication']) == 'yes'
    { password: known ? password : nil, managed: parts['managed'].to_s.include?('yes'),
      supported: parts['supported'].to_s.include?('yes'), limited: limited, key: fingerprint }
  end

  def fingerprint
    blob = @machine['public_key'].to_s.split[1]
    blob && "SHA256:#{[OpenSSL::Digest::SHA256.digest(blob.unpack1('m0'))].pack('m0').delete('=')}"
  end

  def root(session, script)
    command, input, = Remote.privileged(session, @machine, script)
    Remote.run(session, command, timeout: 30, input: input)
  end
end
