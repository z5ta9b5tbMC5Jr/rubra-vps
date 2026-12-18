# Rubra VPS: SSH provisioning, commands and uploads.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

gem 'net-ssh', '~> 7.3'
require 'net/ssh'
require 'ed25519'
require 'logger'
require 'openssl'
require 'securerandom'
require 'shellwords'
require 'stringio'
require 'tempfile'

# SSH access to one machine, using the key Rubra generated for it.
module Remote
  CONNECT_TIMEOUT = 10
  HEAD_LIMIT = 8_192
  TAIL_LIMIT = 24_576
  RETRY = [5, 10, 20, 30].freeze
  UPLOAD_CHUNK = 131_072
  UPLOAD_LIMIT = 1024 * 1024 * 1024
  KEY_FILE = '.ssh/authorized_keys'.freeze

  # Feeds the stored host key to Net::SSH instead of the user's known_hosts files.
  class PinnedHosts
    def initialize(line)
      @line = line
    end

    def search_for(host, options = {})
      keys = @line ? [Net::SSH::Buffer.new(@line.split.last.unpack1('m0')).read_key] : []
      Net::SSH::HostKeys.new(keys, host, self, options)
    end
  end

  # Records the key presented on the first connection.
  class FirstContact
    attr_reader :line

    def verify(arguments)
      key = arguments[:key]
      @line = "#{key.ssh_type} #{[key.to_blob].pack('m0')}"
      true
    end

    def verify_signature
      yield
    end
  end

  # Keeps the beginning and the end of long output.
  class Output
    def initialize
      @head = ''.b
      @tail = ''.b
      @omitted = 0
    end

    def <<(data)
      data = data.b
      room = HEAD_LIMIT - @head.bytesize
      if room.positive?
        @head << data.byteslice(0, room)
        data = data.byteslice(room..) || ''.b
      end
      @tail << data
      excess = @tail.bytesize - TAIL_LIMIT
      if excess.positive?
        @omitted += excess
        @tail = @tail.byteslice(excess..)
      end
      self
    end

    def to_s
      middle = @omitted.positive? ? "\n[... #{@omitted} bytes omitidos ...]\n" : ''
      [@head, middle.b, @tail].join.force_encoding(Encoding::UTF_8).scrub('?')
    end
  end

  module_function

  # Serializes an unencrypted OpenSSH key; the vault encrypts it at rest.
  def generate_key(comment)
    signing = Ed25519::SigningKey.generate
    public_bytes = signing.verify_key.to_bytes
    blob = field('ssh-ed25519') + field(public_bytes)
    check = SecureRandom.bytes(4)
    secret = check + check + blob + field(signing.to_bytes + public_bytes) + field(comment)
    secret << (1..(-secret.bytesize % 8)).to_a.pack('C*')
    body = "openssh-key-v1\0".b + field('none') + field('none') + field('') + [1].pack('N') + field(blob) + field(secret)
    {
      'private_key' => "-----BEGIN OPENSSH PRIVATE KEY-----\n#{[body].pack('m48')}-----END OPENSSH PRIVATE KEY-----\n",
      'public_key' => "ssh-ed25519 #{[blob].pack('m0')} #{comment}"
    }
  end

  def field(value)
    [value.bytesize].pack('N') + value.b
  end

  def fingerprint(line)
    line && "SHA256:#{[OpenSSL::Digest::SHA256.digest(line.split.last.unpack1('m0'))].pack('m0').delete('=')}"
  end

  # Signs in with what the user supplied, installs the machine's own key and proves it works.
  # Yields each step and returns the host key to pin.
  def provision(machine, password:, key:)
    contact = FirstContact.new
    attempt = if password
                { password: password, auth_methods: %w[password keyboard-interactive], use_agent: false, keys: [], keys_only: true }
              elsif key
                { key_data: [key], keys: [], keys_only: true, auth_methods: %w[publickey], use_agent: false }
              else
                # Falls back to the agent and to the default keys in ~/.ssh.
                { auth_methods: %w[publickey] }
              end
    yield 'connect'
    connect(machine, attempt, contact) do |session|
      yield 'install'
      result = run(session, shell(install_script(machine.fetch('public_key'))), timeout: 20)
      unless result['exit_code'] == 0
        if (result['stdout'] + result['stderr']).match?(/password.*(expired|change)/i)
          raise OperationError, 'A VPS exige a troca da senha no primeiro acesso. Troque-a pelo painel ou terminal do provedor e tente novamente.'
        end
        raise OperationError, 'O login funcionou, mas não foi possível gravar a chave na pasta .ssh do usuário.'
      end
    end
    pinned = machine.merge('host_key' => machine['host_key'] || contact.line)
    yield 'verify'
    begin
      with_key(pinned) { |session| run(session, 'true', timeout: 15) }
    rescue AccessDenied
      raise OperationError, 'A chave foi instalada, mas a VPS não aceita login por chave. Verifique PubkeyAuthentication no sshd_config.'
    end
    pinned['host_key']
  end

  def with_key(machine, &block)
    unless machine['private_key'] && machine['host_key']
      raise OperationError, 'Esta máquina ainda não foi configurada. Abra o cadastro no Rubra e informe a senha da VPS.'
    end

    connect(machine, { key_data: [machine['private_key']], keys: [], keys_only: true,
                       use_agent: false, auth_methods: %w[publickey] }, &block)
  end

  def connect(machine, options, contact = nil)
    pinned = machine['host_key']
    session = Net::SSH.start(machine.fetch('host'), machine.fetch('user'), {
      port: machine.fetch('port'), config: false, non_interactive: true, timeout: CONNECT_TIMEOUT,
      known_hosts: PinnedHosts.new(pinned), verify_host_key: pinned ? :always : contact,
      keepalive: true, keepalive_interval: 15, logger: Logger.new(File::NULL)
    }.merge(options))
    yield session
  rescue Net::SSH::HostKeyError
    raise IdentityChanged, 'A identidade desta VPS mudou. Se você reinstalou o servidor, remova a máquina e cadastre de novo. Caso contrário, não prossiga.'
  rescue Net::SSH::AuthenticationFailed
    message = if options[:password]
                'A VPS recusou o usuário ou a senha. Confira os dados e se o provedor permite login por senha.'
              else
                'A VPS não aceitou a chave. Abra o cadastro e informe a senha para configurar o acesso.'
              end
    raise AccessDenied, message
  rescue Net::SSH::ConnectionTimeout, Net::SSH::Timeout, Errno::ETIMEDOUT, Errno::EHOSTUNREACH, Errno::ENETUNREACH
    raise OperationError, 'A VPS não respondeu. Confira o endereço, a porta e o firewall.'
  rescue Errno::ECONNREFUSED
    raise OperationError, 'A VPS recusou a conexão nessa porta. Confira a porta SSH.'
  rescue SocketError
    raise OperationError, 'Endereço não encontrado. Confira o host ou IP.'
  rescue Net::SSH::Exception, IOError, SystemCallError
    raise OperationError, 'A conexão SSH foi interrompida.'
  ensure
    # shutdown! does not wait for the server, so a stuck command cannot hold the app.
    session&.shutdown!
  end

  # Runs one command. `input` is a string or an IO streamed to the remote stdin.
  # `output` receives stdout in full instead of the shortened text.
  def run(session, command, timeout:, input: nil, output: nil)
    stdout = Output.new
    stderr = Output.new
    code = nil
    signal = nil
    source = input.is_a?(String) ? StringIO.new(input) : input
    finished = false
    session.open_channel do |channel|
      channel.on_close { finished = true }
      channel.on_open_failed { raise OperationError, 'A VPS não abriu o canal SSH.' }
      channel.exec(command) do |active, accepted|
        raise OperationError, 'A VPS recusou a execução do comando.' unless accepted

        active.on_data { |_, data| output ? output.write(data) : stdout << data }
        active.on_extended_data { |_, _, data| stderr << data }
        active.on_request('exit-status') { |_, data| code = data.read_long }
        active.on_request('exit-signal') { |_, data| signal = data.read_string }
        if source
          active.on_process do
            if source && active.output.length < UPLOAD_CHUNK
              chunk = source.read(UPLOAD_CHUNK)
              if chunk
                active.send_data(chunk)
              else
                source = nil
                active.eof!
              end
            end
          end
        else
          active.eof!
        end
      end
    end
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + timeout
    expired = false
    session.loop(0.05) do
      expired = Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
      !finished && !expired
    end
    result = { 'exit_code' => code, 'stdout' => stdout.to_s, 'stderr' => stderr.to_s }
    result['signal'] = signal if signal
    if expired && !finished
      result['timed_out'] = true
      result['aviso'] = 'Tempo esgotado. O comando pode continuar em execução na VPS.'
    end
    result
  end

  # Runs an endless command and yields the text before each separator, with its first capture.
  def follow(machine, command, separator, stall:, &block)
    receiver = splitter(separator, 65_536, &block)
    with_key(machine) { |session| stream(session, command, stall: stall, &receiver) }
    raise OperationError, 'A conexão SSH foi interrompida.'
  end

  # Runs one command without limiting its duration, only its silence. Yields the output as it arrives.
  # Text in stderr counts as a sign of life.
  def stream(session, command, stall:, input: nil)
    received = clock
    finished = false
    session.open_channel do |channel|
      channel.on_close { finished = true }
      channel.exec(command) do |active, accepted|
        raise OperationError, 'A VPS recusou a execução do comando.' unless accepted

        active.on_extended_data { received = clock }
        active.on_data do |_, data|
          received = clock
          yield data
        end
        active.send_data(input) if input
      end
    end
    session.loop(0.25) do
      raise OperationError, 'A VPS parou de responder.' if clock - received > stall

      !finished
    end
  end

  # Returns a receiver that yields the text before each separator, with its first capture.
  def splitter(separator, limit)
    buffer = ''.b
    proc do |data|
      buffer << data
      while (match = separator.match(buffer))
        buffer = match.post_match
        yield match.pre_match, match[1]
      end
      raise OperationError, 'Resposta inesperada da VPS.' if buffer.bytesize > limit
    end
  end

  # Repeats a connection until it is refused for good, reporting each failure.
  def persist(report)
    failures = 0
    loop do
      yield -> { failures = 0 }
    rescue AccessDenied, IdentityChanged => error
      # Repeating a refused login could get the user blocked by the server.
      return report.call(error.message)
    rescue OperationError => error
      report.call(error.message)
      sleep RETRY[[failures, RETRY.length - 1].min]
      failures += 1
    end
  end

  # How to run as root in this session: a prefix and what sudo reads. Returns nil when it is not possible.
  def elevation(session, machine)
    return ['', nil] if machine['user'] == 'root'

    prefix, input = machine['password'] ? ["sudo -S -p '' -- ", "#{machine['password']}\n"] : ['sudo -n -- ', nil]
    [prefix, input] if run(session, "#{prefix}true", timeout: 15, input: input)['exit_code'] == 0
  end

  # Wraps a script to run as root when possible. Returns the command, what sudo reads and whether it stayed limited.
  # Redirecting stdin first keeps the password from the script when sudo did not read it.
  def privileged(session, machine, script, stdin: false)
    prefix, input = elevation(session, machine)
    body = stdin ? script : "exec </dev/null\n#{script}"
    [prefix ? "#{prefix}#{shell(body)}" : shell(body), input, prefix.nil?]
  end

  def clock
    Process.clock_gettime(Process::CLOCK_MONOTONIC)
  end

  def execute(machine, command, sudo:, timeout:)
    with_key(machine) do |session|
      if sudo && machine['user'] != 'root'
        # The password goes through stdin, never the command line. Redirecting stdin
        # afterwards keeps it from the command when sudo did not need to read it.
        script = shell("exec </dev/null\n#{command}")
        if machine['password']
          run(session, "sudo -S -p '' -- #{script}", timeout: timeout, input: "#{machine['password']}\n")
        else
          run(session, "sudo -n -- #{script}", timeout: timeout)
        end
      else
        run(session, command, timeout: timeout)
      end
    end
  end

  def upload(machine, source, destination, exclude:, timeout:)
    unless File.absolute_path?(source) && File.exist?(source)
      raise OperationError, 'Caminho local não encontrado. Use um caminho absoluto.'
    end
    raise OperationError, 'Informe um destino absoluto na VPS, como /var/www/app.' unless destination.match?(%r{\A/[^\0\n]+\z})

    target = Shellwords.escape(destination)
    unless File.directory?(source)
      parent = Shellwords.escape(File.dirname(destination))
      return transfer(machine, source, "mkdir -p -- #{parent} && cat > #{target}", timeout)
    end

    Tempfile.create('rubra-upload') do |archive|
      archive.close
      arguments = exclude.map { |pattern| "--exclude=#{pattern}" }
      packed = system(tar, '-czf', archive.path, *arguments, '-C', source, '.', in: File::NULL, out: File::NULL, err: File::NULL)
      raise OperationError, 'Não foi possível compactar a pasta local.' unless packed

      transfer(machine, archive.path, "mkdir -p -- #{target} && tar -xzf - -C #{target}", timeout)
    end
  end

  def transfer(machine, path, command, timeout)
    size = File.size(path)
    raise OperationError, 'O envio ultrapassa o limite de 1 GiB.' if size > UPLOAD_LIMIT

    File.open(path, 'rb') do |input|
      with_key(machine) { |session| run(session, shell(command), timeout: timeout, input: input) }
    end.merge('bytes_enviados' => size)
  end

  def tar
    Gem.win_platform? ? File.join(ENV.fetch('SystemRoot', 'C:/Windows'), 'System32', 'tar.exe') : 'tar'
  end

  def revoke(machine)
    result = with_key(machine) do |session|
      run(session, shell(revoke_script(machine.fetch('public_key'))), timeout: 10)
    end
    result['exit_code'] == 0
  end

  # The account may use fish or csh, so scripts always run in sh.
  def shell(script)
    "sh -c '#{script.gsub("'", %q('"'"'))}'"
  end

  def install_script(public_key)
    key = Shellwords.escape(public_key)
    "umask 077; cd && mkdir -p .ssh && chmod 700 .ssh && touch #{KEY_FILE} && chmod 600 #{KEY_FILE} || exit 1; " \
      "if ! grep -qxF -- #{key} #{KEY_FILE}; then " \
      "if [ -s #{KEY_FILE} ] && [ -n \"$(tail -c 1 #{KEY_FILE})\" ]; then echo >> #{KEY_FILE} || exit 1; fi; " \
      "printf \"%s\\n\" #{key} >> #{KEY_FILE} || exit 1; fi; " \
      'if command -v restorecon >/dev/null 2>&1; then restorecon -R .ssh >/dev/null 2>&1; fi; exit 0'
  end

  # Replaces the file only after the filtered copy was written in full.
  def revoke_script(public_key)
    "umask 077; cd && [ -f #{KEY_FILE} ] || exit 1; " \
      "grep -vxF -- #{Shellwords.escape(public_key)} #{KEY_FILE} > #{KEY_FILE}.rubra; " \
      "if [ $? -le 1 ]; then mv -f #{KEY_FILE}.rubra #{KEY_FILE}; else rm -f #{KEY_FILE}.rubra; exit 1; fi"
  end
end
