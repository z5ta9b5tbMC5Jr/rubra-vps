# Rubra VPS: End-to-end backend tests.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Runs the real backend against a disposable SSH server: npm test
require 'fileutils'
require 'json'
require 'minitest/autorun'
require 'open3'
require 'rbconfig'
require 'sqlite3'
require 'timeout'
require 'tmpdir'

class BackendTest < Minitest::Test
  BACKEND = File.expand_path('../ruby/backend.rb', __dir__)
  RUBY = ENV.fetch('RUBRA_TEST_RUBY', RbConfig.ruby)
  SERVER = File.expand_path('ssh-server.cjs', __dir__)
  PASSWORD = %q(senha ção$1'")

  def self.posix_shell
    return 'sh' unless Gem.win_platform?

    git = ENV['PATH'].split(';').map { |path| File.join(path.tr('\\', '/'), 'git.exe') }.find { |path| File.file?(path) }
    candidates = [ENV['RUBRA_TEST_SH'], git && File.expand_path('../../usr/bin/sh.exe', git),
                  git && File.expand_path('../../bin/sh.exe', git), 'C:/Program Files/Git/usr/bin/sh.exe',
                  File.expand_path('../msys64/usr/bin/sh.exe', File.dirname(RbConfig.ruby))]
    candidates.compact.find { |path| File.file?(path) } || raise('Defina RUBRA_TEST_SH com o caminho de um sh.exe.')
  end

  SHELL = posix_shell

  def setup
    @root = Dir.mktmpdir('rubra teste ')
    @data = File.join(@root, 'data')
    @home = File.join(@root, 'home')
    @bin = File.join(@root, 'bin')
    [@data, @home, @bin].each { |path| FileUtils.mkdir_p(path) }
    start_server
  end

  def teardown
    stop_server
    FileUtils.rm_rf(@root)
  end

  def start_server(port = 0)
    environment = { 'PATH' => [@bin, File.dirname(SHELL), ENV['PATH']].join(File::PATH_SEPARATOR) }
    @server = IO.popen([environment, 'node', SERVER, @home, SHELL, port.to_s])
    @port = Integer(@server.gets)
  end

  def stop_server
    Process.kill('KILL', @server.pid)
    @server.close
  rescue Errno::ESRCH, IOError
    nil
  end

  def call(action, input = nil)
    output, errors, status = Open3.capture3(RUBY, BACKEND, action, @data, stdin_data: JSON.generate(input))
    assert status.success?, errors
    JSON.parse(output)
  end

  # First line printed by the live metrics process.
  def watch
    process = IO.popen([RUBY, BACKEND, 'watch', @data], 'r+')
    Timeout.timeout(30) { JSON.parse(process.gets) }
  ensure
    process.close_write
    Timeout.timeout(5) { Process.wait(process.pid) }
  end

  def mcp(name, arguments = {})
    request = JSON.generate(jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: name, arguments: arguments })
    output, errors, = Open3.capture3(RUBY, BACKEND, 'mcp', @data, stdin_data: "#{request}\n")
    refute_empty output, errors
    result = JSON.parse(output).fetch('result')
    text = result['content'][0]['text']
    result['isError'] ? text : JSON.parse(text)
  end

  # Keeps one MCP process open, like an assistant does.
  def assistant(name = 'claude-code')
    process = IO.popen([RUBY, BACKEND, 'mcp', @data], 'r+', encoding: 'UTF-8')
    ask = lambda do |method, params|
      process.puts JSON.generate(jsonrpc: '2.0', id: 1, method: method, params: params)
      JSON.parse(process.gets).fetch('result')
    end
    ask.call('initialize', { clientInfo: { name: name } })
    yield(lambda do |tool, arguments|
      result = ask.call('tools/call', { name: tool, arguments: arguments })
      text = result['content'][0]['text']
      result['isError'] ? text : JSON.parse(text)
    end)
  ensure
    process.close
  end

  # Stands in for the open app: yields a function that waits for a matching event.
  def inbox
    process = IO.popen([RUBY, BACKEND, 'inbox', @data], 'r+', encoding: 'UTF-8')
    process.gets
    yield(lambda do |status|
      Timeout.timeout(20) do
        loop do
          event = JSON.parse(process.gets).find { |entry| entry['status'] == status }
          break event if event
        end
      end
    end)
  ensure
    process.close
  end

  def events
    found = nil
    process = IO.popen([RUBY, BACKEND, 'inbox', @data], 'r+', encoding: 'UTF-8')
    found = JSON.parse(process.gets)
  ensure
    process.close
    found
  end

  def machine(changes = {})
    { name: 'Produção', host: '127.0.0.1', user: 'root', port: @port, access: 'full', password: PASSWORD }.merge(changes)
  end

  def save(changes = {})
    result = call('save', machine(changes))
    assert_nil result['error']
    result['value']
  end

  def authorized_keys
    File.join(@home, '.ssh', 'authorized_keys')
  end

  def test_password_installs_a_key_that_then_works_alone
    FileUtils.mkdir_p(File.dirname(authorized_keys))
    File.binwrite(authorized_keys, 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8g outra')
    saved = save

    assert saved['configured']
    assert_match(/\ASHA256:/, saved['fingerprint'])
    refute saved.key?('password')
    refute saved.key?('private_key')
    assert_equal [saved['id'], true], watch.then { |line| [line['id'], line.dig('data', 'reachable')] }
    lines = File.readlines(authorized_keys, chomp: true)
    assert_equal 2, lines.length
    assert lines.first.end_with?('outra')

    assert_equal({ 'revoked' => true }, call('remove', saved['id'])['value'])
    assert_equal lines.first(1), File.readlines(authorized_keys, chomp: true)
    assert_empty call('list')['value']
  end

  def test_everything_is_encrypted_on_disk
    save(name: 'NomeReconhecivel')
    stored = Dir.glob(File.join(@data, '*')).map { |path| File.binread(path) }.join
    ['NomeReconhecivel', '127.0.0.1', 'PRIVATE KEY', 'senha'].each { |text| refute_includes stored, text }
  end

  def test_wrong_password_saves_nothing
    assert_match(/recusou o usuário ou a senha/, call('save', machine(password: 'errada'))['error'])
    assert_empty call('list')['value']
    refute_path_exists authorized_keys
  end

  def test_unreachable_port
    stop_server
    assert_match(/não respondeu|recusou a conexão/, call('save', machine)['error'])
  end

  def test_live_metrics
    { 'head' => '[ "$3" = /proc/stat ] || exec /usr/bin/head "$@"; n=$(($(/usr/bin/cat "$HOME/n" 2>/dev/null || echo 0) + 1)); echo $n > "$HOME/n"; ' \
                'echo "cpu $((n * 25)) 0 0 $((n * 75)) 0 0 0 0 0 0"',
      'cat' => 'case "$*" in *loadavg*) echo "0.50 0.40 0.30 1/99 9"; echo "3600.5 10.0";; *) exec /usr/bin/cat "$@";; esac',
      'grep' => 'case "$*" in *MemTotal*) echo "MemTotal: 4000 kB"; echo "MemAvailable: 1000 kB";; *processor*) echo 2;; ' \
                '*) exec /usr/bin/grep "$@";; esac',
      'df' => 'echo "/dev/sda1 100 40 60 40% /"' }.each do |name, body|
      File.binwrite(File.join(@bin, name), "#!/bin/sh\n#{body}\n")
      File.chmod(0o755, File.join(@bin, name))
    end
    save
    data = watch['data']
    assert_equal [0.25, 2, 3600], data.values_at('cpuUsage', 'cpus', 'uptimeSeconds')
    assert_equal({ 'total' => 4000, 'available' => 1000 }, data['memoryKiB'])
    assert_equal 60, data['disk']['availableKiB']
  end

  def test_changed_server_identity_is_refused
    saved = save
    port = @port
    stop_server
    start_server(port)
    assert_match(/identidade desta VPS mudou/, watch['error'])
    assert_match(/identidade desta VPS mudou/, call('save', machine(id: saved['id']))['error'])
  end

  def test_editing_permission_keeps_credentials
    saved = save
    edited = save(id: saved['id'], access: 'read', password: '')
    assert edited['hasPassword']
    assert_equal 'read', edited['access']
    assert_equal 1, File.readlines(authorized_keys).length
  end

  def test_access_levels
    none = save(name: 'A', access: 'none')
    read = save(name: 'B', access: 'read')
    assert_equal [read['id']], mcp('listar_vps').map { |entry| entry['id'] }
    assert_match(/indisponível/, mcp('consultar_vps', id: none['id'], consulta: 'availability'))
    assert_equal({ 'reachable' => true }, mcp('consultar_vps', id: read['id'], consulta: 'availability'))
    assert_match(/apenas consultas/, mcp('executar_comando', id: read['id'], comando: 'id'))
    assert_match(/apenas consultas/, mcp('enviar_arquivos', id: read['id'], origem: BACKEND, destino: '/tmp/x'))
  end

  def test_commands
    id = save['id']
    result = mcp('executar_comando', id: id, comando: "echo 'olá'; echo falha >&2; exit 3")
    assert_equal [3, "olá\n", "falha\n"], result.values_at('exit_code', 'stdout', 'stderr')

    long = mcp('executar_comando', id: id, comando: 'echo inicio; head -c 200000 /dev/zero | tr "\\0" x; echo fim')['stdout']
    assert_operator long.bytesize, :<, 40_000
    assert long.start_with?('inicio')
    assert long.end_with?("fim\n")

    started = Time.now
    assert mcp('executar_comando', id: id, comando: 'sleep 20', tempo_limite: 1)['timed_out']
    assert_operator Time.now - started, :<, 12
    assert_equal 'Argumentos inválidos.', mcp('executar_comando', id: id, comando: 'id', tempo_limite: 9999)
  end

  # The stand-ins behave like sudo with a password and with NOPASSWD.
  def test_sudo_never_exposes_the_password
    id = save(user: 'operador')['id']
    { 'read -r senha; printf %s "$senha" > "$HOME/recebida"; ' => PASSWORD, '' => nil }.each do |reading, received|
      File.binwrite(File.join(@bin, 'sudo'), "#!/bin/sh\n#{reading}while [ \"$1\" != -- ]; do shift; done; shift; exec \"$@\"\n")
      File.chmod(0o755, File.join(@bin, 'sudo'))
      result = mcp('executar_comando', id: id, comando: "cat; echo 'como root'", sudo: true)
      assert_equal "como root\n", result['stdout'], result['stderr']
      assert_equal received, File.read(File.join(@home, 'recebida'), encoding: 'UTF-8') if received
    end
  end

  def test_history_records_changes_without_credentials
    id = save['id']
    assistant do |call|
      call.call('consultar_vps', { id: id, consulta: 'availability' })
      call.call('executar_comando', { id: id, comando: "DB_PASSWORD=abc123 true; cat >/dev/null <<'FIM'\n#{PASSWORD}\nFIM\nexit 4" })
      call.call('enviar_arquivos', { id: id, origem: 'Z:/inexistente', destino: '/tmp/x' })
    end
    upload, command = events
    assert_equal 2, events.length
    assert_equal ['failed', 'enviar_arquivos'], upload.values_at('status', 'tool')
    assert_equal ['done', 4, 'claude-code', 'Produção'], command.values_at('status', 'exitCode', 'client', 'machine')
    assert_includes command['arguments']['comando'], 'DB_PASSWORD=••••'
    refute_includes JSON.generate(command), 'abc123'
    refute_includes JSON.generate(command), PASSWORD
    call('clear-history')
    assert_empty events
  end

  def test_redaction
    require_relative '../ruby/history'
    {
      'curl -H "Authorization: Bearer abcdefghijkl" x' => 'abcdefghijkl',
      'psql postgres://app:s3gredo@db/x' => 's3gredo',
      'mysql -u root -ps3gredo loja' => 's3gredo',
      'tool --api-key "s3gredo com espaço"' => 's3gredo com espaço',
      "export STRIPE_SECRET='s3gredo'" => 's3gredo',
      '{"token": "s3gredo"}' => 's3gredo',
      'git clone https://ghp_abcdefghijklmnopqrstuvwxyz0123@github.com/x' => 'ghp_abc'
    }.each { |text, secret| refute_includes Redaction.clean(text), secret }
    plain = 'cd /var/www && docker compose up -d --build && tail -n 50 app.log'
    assert_equal plain, Redaction.clean(plain)
  end

  def test_approval_needs_the_app_open
    id = save(access: 'ask')['id']
    assert_match(/abrir o Rubra VPS/, mcp('executar_comando', id: id, comando: 'touch "$HOME/feito"'))
    assert_empty events
  end

  def test_approval_runs_only_what_was_approved
    id = save(access: 'ask')['id']
    inbox do |wait_for|
      assistant do |call|
        denied = Thread.new { call.call('executar_comando', { id: id, comando: 'touch "$HOME/recusado"' }) }
        event = wait_for.call('pending')
        assert_equal 'touch "$HOME/recusado"', event['arguments']['comando']
        call('decide', { id: event['id'], approve: false })
        assert_match(/recusou/, denied.value)

        approved = Thread.new { call.call('executar_comando', { id: id, comando: 'echo TOKEN=abc123', tempo_limite: 5 }) }
        event = wait_for.call('pending')
        assert_equal 'echo TOKEN=abc123', event['arguments']['comando']
        call('decide', { id: event['id'], approve: true })
        assert_equal "TOKEN=abc123\n", approved.value['stdout']
        assert_match(/já foi executado/, call.call('continuar_pedido', { pedido: event['id'] }))
        assert_match(/já foi respondido/, call('decide', { id: event['id'], approve: true })['error'])
      end
    end
    refute_path_exists File.join(@home, 'recusado')
    assert_equal %w[done denied], events.map { |event| event['status'] }
    refute_includes JSON.generate(events), 'abc123'
  end

  def test_late_approval_runs_in_the_next_call
    id = save(access: 'ask')['id']
    inbox do |wait_for|
      assistant do |call|
        first = Thread.new { call.call('executar_comando', { id: id, comando: 'echo x >> "$HOME/vezes"' }) }
        event = wait_for.call('pending')
        sleep 6
        call('decide', { id: event['id'], approve: true })
        assert_equal 'aprovado', first.value['status']
        refute_path_exists File.join(@home, 'vezes')
        assert_equal 0, call.call('continuar_pedido', { pedido: event['id'] })['exit_code']
        assert_equal "x\n", File.read(File.join(@home, 'vezes'))
      end
    end
  end

  def test_temporary_grant_and_revocation
    id = save(access: 'ask')['id']
    inbox do |wait_for|
      assistant do |call|
        first = Thread.new { call.call('executar_comando', { id: id, comando: 'true', tempo_limite: 5 }) }
        call('decide', { id: wait_for.call('pending')['id'], approve: true, minutes: 15 })
        assert_equal 0, first.value['exit_code']
        assert_operator call('list')['value'][0]['allowUntil'], :>, Time.now.to_i + 800
        assert_equal 0, call.call('executar_comando', { id: id, comando: 'true' })['exit_code']

        assert_nil save(id: id, access: 'ask', password: '')['allowUntil']
        blocked = Thread.new { call.call('executar_comando', { id: id, comando: 'true' }) }
        call('decide', { id: wait_for.call('pending')['id'], approve: false })
        assert_match(/recusou/, blocked.value)
      end
    end
  end

  def test_uploads
    id = save['id']
    source = File.join(@root, 'projeto')
    FileUtils.mkdir_p([File.join(source, 'src'), File.join(source, 'node_modules')])
    content = Random.bytes(3_000_000)
    File.binwrite(File.join(source, 'src', 'dados.bin'), content)
    File.write(File.join(source, 'node_modules', 'x'), 'x')
    target = mcp('executar_comando', id: id, comando: 'cd && pwd')['stdout'].chomp

    folder = mcp('enviar_arquivos', id: id, origem: source, destino: "#{target}/meu app")
    assert_equal 0, folder['exit_code'], folder['stderr']
    assert_equal content, File.binread(File.join(@home, 'meu app', 'src', 'dados.bin'))
    refute_path_exists File.join(@home, 'meu app', 'node_modules')

    file = mcp('enviar_arquivos', id: id, origem: File.join(source, 'src', 'dados.bin'), destino: "#{target}/novo/a.bin")
    assert_equal 0, file['exit_code'], file['stderr']
    assert_equal content, File.binread(File.join(@home, 'novo', 'a.bin'))
    assert_match(/destino absoluto/, mcp('enviar_arquivos', id: id, origem: source, destino: 'relativo'))
  end

  def test_migrates_plain_profiles
    database = SQLite3::Database.new(File.join(@data, 'profiles.sqlite3'))
    database.execute('CREATE TABLE profiles (id TEXT, name TEXT, host TEXT, user TEXT, port INTEGER, enabled INTEGER)')
    database.execute("INSERT INTO profiles VALUES ('abc-12345', 'Antiga', '127.0.0.1', 'root', ?, 1)", [@port])
    database.close

    migrated = call('list')['value'].first
    assert_equal ['Antiga', 'read', false], migrated.values_at('name', 'access', 'configured')
    assert_empty mcp('listar_vps')
    blocked = save(id: 'abc-12345', name: 'Antiga', access: 'none', password: '')
    refute blocked['configured']
    assert save(id: 'abc-12345', name: 'Antiga')['configured']
  end
end
