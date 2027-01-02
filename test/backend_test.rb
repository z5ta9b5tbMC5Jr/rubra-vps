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

  # Opens a process that stays on, like the app does, and yields it after sending the first line.
  def stream(action, input)
    process = IO.popen([RUBY, BACKEND, action, @data], 'r+', encoding: 'UTF-8')
    process.puts JSON.generate(input)
    Timeout.timeout(30) { yield process }
  ensure
    process.close_write
    Timeout.timeout(5) { Process.wait(process.pid) }
  end

  # Puts a command in front of the real ones on the VPS.
  def stand_in(name, body)
    File.binwrite(File.join(@bin, name), "#!/bin/sh\n#{body}\n")
    File.chmod(0o755, File.join(@bin, name))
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

  def test_overview
    stand_in('docker', <<~'SH')
      case "$*" in
        "ps -a "*) printf 'a1\tloja-api-1\tloja:1\trunning\tUp 4 days (healthy)\t127.0.0.1:8090->8080/tcp, 9000/tcp\tloja\tapi\n'
                   printf 'b2\tmigra\tloja:1\texited\tExited (0) 2 hours ago\t\t\t\n';;
        "ps -q") echo a1;;
        inspect*) printf '/loja-api-1\ttraefik.http.routers.a.rule=Host(`t1.exemplo.com`) || Host(`t2.exemplo.com`)\n/loja-api-1\ttraefik.http.routers.a.tls=true\n';;
      esac
    SH
    stand_in('systemctl', <<~'SH')
      printf 'Id=nginx.service\nDescription=Servidor\nLoadState=loaded\nActiveState=active\nSubState=running\nFragmentPath=/usr/lib/systemd/system/nginx.service\n\n'
      printf 'Id=loja.service\nDescription=Loja\nLoadState=loaded\nActiveState=failed\nSubState=failed\nFragmentPath=/etc/systemd/system/loja.service\n\n'
      printf 'Id=dbus.service\nDescription=Bus\nLoadState=loaded\nActiveState=active\nSubState=running\nFragmentPath=/usr/lib/systemd/system/dbus.service\n\n'
      printf 'Id=nada.service\nDescription=\nLoadState=not-found\nActiveState=inactive\nSubState=dead\nFragmentPath=\n'
    SH
    stand_in('ss', <<~'SH')
      echo 'Netid State Recv-Q Send-Q Local Address:Port Peer Address:Port Process'
      echo 'tcp LISTEN 0 511 0.0.0.0:443 0.0.0.0:* users:(("nginx",pid=1,fd=5),("nginx",pid=2,fd=5))'
      echo 'tcp LISTEN 0 511 [::]:443 [::]:* users:(("nginx",pid=1,fd=5))'
      echo 'tcp LISTEN 0 511 127.0.0.1:8090 0.0.0.0:* users:(("docker-proxy",pid=3,fd=5))'
      echo 'tcp LISTEN 0 511 *:3000 *:*'
    SH
    File.write(File.join(@home, 'nginx.conf'), <<~'CONF')
      http { # server { server_name comentado.com; }
        upstream painel { server 127.0.0.1:8090; }
        server { listen 80; server_name loja.com
            www.loja.com; return 301 https://$host$request_uri; location ^~ /.well-known/ { root /var/www/acme; } }
        server { listen 443 ssl; server_name loja.com www.loja.com; if ($host ~ "^a{2}$") { return 404; }
          location /img/ { proxy_pass http://127.0.0.1:1; } location / { proxy_pass http://painel; } }
        server { listen 80 default_server; server_name _ localhost "~^x(.+)$"; root /var/www; }
      }
    CONF
    stand_in('nginx', 'cat "$HOME/nginx.conf"')
    stand_in('apache2ctl', 'printf "*:443 unico.com (/etc/a.conf:1)\\n  port 80 namevhost dois.com (/etc/a.conf:9)\\n  alias www.dois.com\\n"')
    proxy = ->(address) { [{ handler: 'reverse_proxy', upstreams: [{ dial: address }] }] }
    routes = [{ match: [{ path: ['/x'] }], handle: proxy.call('outro:1') }, { handle: proxy.call('api:8080') }]
    site = { match: [{ host: ['c.com'] }], handle: [{ handler: 'subroute', routes: routes }] }
    File.write(File.join(@home, 'caddy.json'), JSON.generate(apps: { http: { servers: { s: { listen: [':443'], routes: [site] } } } }))
    stand_in('curl', 'cat "$HOME/caddy.json"')

    data = stream('overview', { id: save['id'] }) { |process| JSON.parse(process.gets) }['data']
    refute data['limited']
    assert_equal [%w[loja-api-1 running], %w[migra exited]], data['containers'].map { |entry| entry.values_at('name', 'state') }.sort
    assert_equal [['dbus.service', true], ['loja.service', false], ['nginx.service', false]], data['services'].map { |entry| entry.values_at('name', 'system') }
    assert_equal [[443, true, 'nginx'], [3000, true, nil], [8090, false, 'loja-api-1']], data['ports'].map { |entry| entry.values_at('port', 'public', 'owner') }
    assert_equal [['c.com', true, 'Caddy', 'loja-api-1'], ['dois.com', false, 'Apache', nil], ['loja.com', true, 'Nginx', 'loja-api-1'],
                  ['t1.exemplo.com', true, 'Traefik', 'loja-api-1'], ['t2.exemplo.com', true, 'Traefik', 'loja-api-1'], ['unico.com', true, 'Apache', nil],
                  ['www.dois.com', false, 'Apache', nil], ['www.loja.com', true, 'Nginx', 'loja-api-1']],
                 data['sites'].map { |entry| entry.values_at('host', 'tls', 'server', 'container') }
  end

  def test_logs_and_restart
    stand_in('docker', 'if [ "$1" = logs ]; then echo "$*"; printf "olá"; sleep 1; echo " mundo" >&2; else echo "$*" >> "$HOME/feito"; [ "$2" != quebrado ] || { echo "sem imagem" >&2; exit 1; }; fi')
    id = save['id']
    lines = stream('logs', { id: id, kind: 'container', name: 'api' }) { |process| Array.new(3) { JSON.parse(process.gets) } }
    assert lines[0]['started']
    assert_equal "logs --tail 300 -f api\nolá mundo\n", lines.drop(1).map { |line| line['text'] }.join

    assert_equal({ 'restarted' => true, 'detail' => '' }, call('restart', { id: id, kind: 'container', name: 'api' })['value'])
    assert_equal({ 'restarted' => false, 'detail' => 'sem imagem' }, call('restart', { id: id, kind: 'container', name: 'quebrado' })['value'])
    assert_equal "restart api\nrestart quebrado\n", File.read(File.join(@home, 'feito'))
    [['container', '-f'], ['container', 'a; id'], ['service', 'nginx'], ['service', '--now.service'], ['outro', 'api'], ['container', nil]].each do |kind, name|
      assert_equal 'Item inválido.', call('restart', { id: id, kind: kind, name: name })['error']
      assert_equal 'Item inválido.', stream('logs', { id: id, kind: kind, name: name }) { |process| JSON.parse(process.gets) }['error']
    end
  end

  def test_pm2_apps
    id = save['id']
    user = mcp('executar_comando', id: id, comando: 'id -un')['stdout'].strip
    FileUtils.mkdir_p(File.join(@home, 'node', 'bin'))
    apps = [{ name: 'api', pm2_env: { status: 'online', restart_time: 2, exec_mode: 'cluster_mode', env: { TOKEN: 'segredo' } }, monit: { memory: 52_428_800 } },
            { name: 'api', pm2_env: { status: 'online', restart_time: 1, exec_mode: 'cluster_mode' }, monit: { memory: 52_428_800 } },
            { name: 'fila', pm2_env: { status: 'errored', restart_time: 15, exec_mode: 'fork_mode' }, monit: { memory: 0 } }]
    File.write(File.join(@home, 'jlist.json'), JSON.generate(apps))
    pm2 = File.join(@home, 'node', 'bin', 'pm2')
    File.binwrite(pm2, <<~SH)
      #!/bin/sh
      case "$1" in
        jlist) echo "aviso do pm2"; cat "$HOME/jlist.json";;
        logs) echo "$*";;
        *) echo "$PM2_HOME $*" >> "$HOME/feito";;
      esac
    SH
    File.chmod(0o755, pm2)
    stand_in('pgrep', 'echo 4242')
    stand_in('readlink', 'echo "$HOME/node/bin/node"')
    stand_in('ps', <<~SH)
      case "$*" in
        "-eo user:32=,args=") echo "#{user} PM2 v5.3.0: God Daemon (/casa/.pm2)"; echo "#{user} bash";;
        *) echo "PM2 v5.3.0: God Daemon (/casa/.pm2)";;
      esac
    SH

    data = stream('overview', { id: id }) { |process| JSON.parse(process.gets) }['data']
    assert_equal [['api', 2, 'online', 3, 104_857_600, 'cluster'], ['fila', 1, 'errored', 15, 0, 'fork']],
                 data['pm2'].map { |app| app.values_at('name', 'instances', 'state', 'restarts', 'memory', 'mode') }
    refute_includes JSON.generate(data), 'segredo'

    name = "#{user}:api"
    lines = stream('logs', { id: id, kind: 'pm2', name: name }) { |process| Array.new(2) { JSON.parse(process.gets) } }
    assert_equal "logs api --raw --lines 300\n", lines[1]['text']
    assert call('restart', { id: id, kind: 'pm2', name: name })['value']['restarted']
    assert_equal "/casa/.pm2 restart api\n", File.read(File.join(@home, 'feito'))
    ["#{user}:", ':api', "a b:api", "#{user}:a/b"].each do |invalid|
      assert_equal 'Item inválido.', call('restart', { id: id, kind: 'pm2', name: invalid })['error']
    end
  end

  def test_command_from_the_app_on_several_machines
    first = save['id']
    second = save(name: 'Homologação', user: 'operador')['id']
    stand_in('sudo', 'read -r senha; [ "$senha" = "$(cat "$HOME/senha")" ] || exit 1; while [ "$1" != -- ]; do shift; done; shift; COMO=root exec "$@"')
    File.binwrite(File.join(@home, 'senha'), PASSWORD)
    results = [first, second].map { |id| call('run-command', { id: id, command: 'echo "${COMO:-sem} olá"; exit 2', sudo: true })['value'] }
    # The first machine signs in as root, so sudo is not needed there.
    assert_equal [[2, "sem olá\n"], [2, "root olá\n"]], results.map { |result| result.values_at('exit_code', 'stdout') }

    recorded = events.select { |event| event['client'] == 'Rubra' }
    assert_equal [%w[Homologação done], %w[Produção done]], recorded.map { |event| event.values_at('machine', 'status') }
    assert recorded.all? { |event| event['exitCode'] == 2 && event['arguments']['sudo'] }
    refute_includes JSON.generate(recorded), PASSWORD

    assert_equal 'Digite um comando.', call('run-command', { id: first, command: '  ' })['error']
    assert_equal 'Máquina não encontrada.', call('run-command', { id: 'outra', command: 'id' })['error']
  end

  def test_file_edits_can_be_undone
    id = save['id']
    home = files(id, 'list')['value']['path']
    File.write(File.join(@home, 'app.conf'), "antes\n")
    assert mcp('editar_arquivo', id: id, caminho: "#{home}/app.conf", conteudo: "depois\n")['salvo']
    assert_equal "depois\n", File.read(File.join(@home, 'app.conf'))
    event = events.find { |entry| entry['tool'] == 'editar_arquivo' }
    assert_equal ['done', true, "depois\n"], [event['status'], event['undoable'], event['arguments']['conteudo']]

    assert call('undo', { id: event['id'] })['value']
    assert_equal "antes\n", File.read(File.join(@home, 'app.conf'))
    assert events.find { |entry| entry['id'] == event['id'] }['undoneAt']
    assert_equal 'Não há cópia para desfazer esta alteração.', call('undo', { id: event['id'] })['error']

    # A file the assistant created goes away.
    mcp('editar_arquivo', id: id, caminho: "#{home}/novo.txt", conteudo: 'novo')
    created = events.find { |entry| entry['arguments']['caminho'] == "#{home}/novo.txt" }
    assert call('undo', { id: created['id'] })['value']
    refute File.exist?(File.join(@home, 'novo.txt'))

    # Someone changed it again: undoing would lose that.
    mcp('editar_arquivo', id: id, caminho: "#{home}/app.conf", conteudo: "ia\n")
    File.write(File.join(@home, 'app.conf'), "manual\n")
    changed = events.find { |entry| entry['arguments']['conteudo'] == "ia\n" }
    assert_match(/mudou depois/, call('undo', { id: changed['id'] })['error'])
    assert_equal "manual\n", File.read(File.join(@home, 'app.conf'))

    File.binwrite(File.join(@home, 'dados.bin'), "\0\1")
    assert_match(/só guarda cópia/, mcp('editar_arquivo', id: id, caminho: "#{home}/dados.bin", conteudo: 'x'))
    assert_equal "\0\1", File.binread(File.join(@home, 'dados.bin'))
  end

  def test_restart_uses_sudo_when_it_is_available
    id = save(user: 'operador')['id']
    stand_in('systemctl', 'echo "$COMO $*" >> "$HOME/feito"')
    stand_in('sudo', 'read -r senha; [ "$senha" = "$(cat "$HOME/senha")" ] || exit 1; while [ "$1" != -- ]; do shift; done; shift; COMO=root exec "$@"')
    [PASSWORD, 'outra'].each do |password|
      File.binwrite(File.join(@home, 'senha'), password)
      assert call('restart', { id: id, kind: 'service', name: 'loja@1.service' })['value']['restarted']
    end
    assert_equal "root restart loja@1.service\n restart loja@1.service\n", File.read(File.join(@home, 'feito'))
  end

  def test_terminal
    output = ''.b
    closed = stream('terminal', { id: save['id'], cols: 90, rows: 30 }) do |process|
      assert JSON.parse(process.gets)['open']
      process.puts JSON.generate(cols: 120, rows: 40)
      process.puts JSON.generate(data: "echo \"$TAMANHO olá\"; echo erro >&2\nexit\n")
      loop do
        line = JSON.parse(process.gets)
        break line['closed'] unless line['data']

        output << line['data'].unpack1('m0')
      end
    end
    assert closed
    assert_includes output.force_encoding('UTF-8'), '90x30 olá'
    assert_includes output, 'erro'
    assert_equal '120x40', File.read(File.join(@home, 'tamanho'))
  end

  def test_changed_server_identity_is_refused
    saved = save
    port = @port
    stop_server
    start_server(port)
    assert_match(/identidade desta VPS mudou/, watch['error'])
    assert_match(/identidade desta VPS mudou/, stream('terminal', { id: saved['id'], cols: 80, rows: 24 }) { |process| JSON.parse(process.gets) }['error'])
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

  def files(id, operation, values = {})
    call('files', { id: id, operation: operation }.merge(values))
  end

  def test_files
    id = save['id']
    listing = files(id, 'list')['value']
    home = listing['path']
    assert home.start_with?('/')
    refute listing['limited']

    assert_equal "#{home}/pasta", files(id, 'create', path: home, name: 'pasta', folder: true)['value']['path']
    files(id, 'create', path: "#{home}/pasta", name: 'nota.txt')
    assert_equal 'Já existe um item com esse nome.', files(id, 'create', path: home, name: 'pasta', folder: true)['error']
    assert files(id, 'write', path: "#{home}/pasta/nota.txt", content: "olá\nmundo\n")['value']['saved']
    assert_equal "olá\nmundo\n", File.read(File.join(@home, 'pasta', 'nota.txt'), encoding: 'UTF-8')
    assert_equal "olá\nmundo\n", files(id, 'read', path: "#{home}/pasta/nota.txt")['value']['content']
    entries = files(id, 'list', path: "#{home}/pasta/")['value']['entries']
    assert_equal [['nota.txt', false, 11]], entries.map { |entry| entry.values_at('name', 'folder', 'size') }

    File.binwrite(File.join(@home, 'imagem.bin'), "\x89PNG\0\x01".b)
    assert_match(/não é texto/, files(id, 'read', path: "#{home}/imagem.bin")['error'])
    assert_match(/não encontrado/, files(id, 'read', path: "#{home}/nada")['error'])

    assert_equal "#{home}/pasta/novo nome.txt", files(id, 'rename', path: "#{home}/pasta/nota.txt", name: 'novo nome.txt')['value']['path']
    assert_path_exists File.join(@home, 'pasta', 'novo nome.txt')

    source = File.join(@root, 'local')
    FileUtils.mkdir_p(File.join(source, 'site', 'css'))
    content = Random.bytes(2_000_000)
    File.binwrite(File.join(source, 'site', 'css', 'a.bin'), content)
    File.write(File.join(source, 'leia.txt'), 'oi')
    assert_equal 2, files(id, 'upload', path: "#{home}/pasta", sources: [File.join(source, 'site'), File.join(source, 'leia.txt')])['value']['sent']
    assert_equal content, File.binread(File.join(@home, 'pasta', 'site', 'css', 'a.bin'))
    assert_equal 'oi', File.read(File.join(@home, 'pasta', 'leia.txt'))

    target = File.join(@root, 'baixado.bin')
    assert_equal content.bytesize, files(id, 'download', path: "#{home}/pasta/site/css/a.bin", target: target)['value']['bytes']
    assert_equal content, File.binread(target)
    archive = File.join(@root, 'site.tar.gz')
    files(id, 'download', path: "#{home}/pasta/site", target: archive)
    assert_equal "\x1f\x8b".b, File.binread(archive, 2)
    assert_match(/não foi possível baixar/i, files(id, 'download', path: "#{home}/nada", target: File.join(@root, 'x'))['error'])
    refute_path_exists File.join(@root, 'x')
    refute_path_exists File.join(@root, 'x.rubra-parcial')

    assert files(id, 'delete', path: "#{home}/pasta")['value']['deleted']
    refute_path_exists File.join(@home, 'pasta')
    assert_match(/raiz do sistema/, files(id, 'delete', path: '/etc')['error'])
    ['relativo', "/a\nb", nil].each { |path| assert_equal 'Caminho inválido.', files(id, 'read', path: path)['error'] }
    ['', 'a/b', '..'].each { |name| assert_equal 'Nome inválido.', files(id, 'create', path: home, name: name)['error'] }
    assert_match(/não encontrada/, files(id, 'list', path: "#{home}/nenhuma")['error'])
  end

  def test_files_use_sudo_without_mixing_the_password_into_the_content
    id = save(user: 'operador')['id']
    File.binwrite(File.join(@home, 'senha'), PASSWORD)
    stand_in('sudo', 'read -r senha; [ "$senha" = "$(cat "$HOME/senha")" ] || exit 1; while [ "$1" != -- ]; do shift; done; shift; touch "$HOME/usou-sudo"; exec "$@"')
    listing = files(id, 'list')['value']
    refute listing['limited']
    assert files(id, 'write', path: "#{listing['path']}/config.conf", content: "porta 80\n")['value']['saved']
    assert_equal "porta 80\n", File.read(File.join(@home, 'config.conf'))
    assert_path_exists File.join(@home, 'usou-sudo')
  end

  def test_alerts_start_with_what_is_already_wrong_on_disk_only
    stand_in('df', 'echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "/dev/sda1 100 95 5 95% /"')
    stand_in('docker', 'printf "web\texited\napi\trunning\n"')
    stand_in('systemctl', 'echo "certbot.service loaded failed failed Certbot"')
    id = save['id']
    alert = stream('alerts', {}) { |process| JSON.parse(process.gets) }
    assert_equal [id, 'disk', true, 0.95], alert.values_at('id', 'key', 'active', 'value')
  end

  def test_alert_rules
    require_relative '../ruby/remote'
    require_relative '../ruby/watchdog'
    alerts = []
    judge = Watchdog::Judge.new { |alert| alerts << alert.values_at(:key, :active) }
    sample = lambda do |values = {}|
      judge.sample({ disk: 0.5, memory: 0.5, containers: { 'web' => 'running', 'db' => 'exited' }, services: ['velho.service'] }.merge(values), 0)
    end
    sample.call
    assert_empty alerts
    sample.call(containers: { 'web' => 'exited', 'db' => 'exited' }, services: %w[velho.service loja.service])
    assert_equal [['container:web', true], ['service:loja.service', true]], alerts.shift(2)
    sample.call(disk: 0.91)
    assert_equal [['disk', true], ['container:web', false], ['service:loja.service', false]], alerts.shift(3)
    sample.call(disk: 0.87)
    assert_empty alerts
    sample.call(disk: 0.8)
    assert_equal [['disk', false]], alerts.shift(1)
    2.times { sample.call(memory: 0.05) }
    assert_empty alerts
    sample.call(memory: 0.05)
    assert_equal [['memory', true]], alerts.shift(1)
    sample.call(memory: 0.2)
    assert_equal [['memory', false]], alerts.shift(1)
    judge.failure('caiu', refused: false, now: 100)
    judge.failure('caiu', refused: false, now: 200)
    assert_empty alerts
    judge.failure('caiu', refused: false, now: 230)
    assert_equal [['offline', true]], alerts.shift(1)
    sample.call
    assert_equal [['offline', false]], alerts.shift(1)
    judge.failure('recusou', refused: true)
    assert_equal [['access', true]], alerts
  end

  def test_password_login
    ssh = File.join(@root, 'ssh')
    FileUtils.mkdir_p(File.join(ssh, 'sshd_config.d'))
    File.write(File.join(ssh, 'sshd_config'), "Include sshd_config.d/*.conf\nPasswordAuthentication yes\n")
    rule = File.join(ssh, 'sshd_config.d', '00-rubra.conf')
    stand_in('sshd', <<~SH)
      [ "$1" = -t ] && exit 0
      if [ -f "#{rule}" ] && [ ! -f "$HOME/teimoso" ]; then echo "passwordauthentication no"; echo "kbdinteractiveauthentication no"
      else echo "passwordauthentication yes"; echo "kbdinteractiveauthentication no"; fi
    SH
    stand_in('systemctl', 'echo "$*" >> "$HOME/recargas"')
    ENV['RUBRA_TEST_SSH_DIRECTORY'] = ssh
    id = save['id']
    status = call('security', { id: id })['value']
    assert_equal [true, true, false, false], status.values_at('password', 'supported', 'managed', 'limited')
    assert_match(/\ASHA256:/, status['key'])

    off = call('password-login', { id: id, enabled: false })['value']
    assert_equal [false, true], off.values_at('password', 'managed')
    assert_includes File.read(rule), 'PasswordAuthentication no'
    assert_equal "reload ssh\n", File.read(File.join(@home, 'recargas'))

    on = call('password-login', { id: id, enabled: true })['value']
    assert_equal [true, false], on.values_at('password', 'managed')
    refute_path_exists rule

    FileUtils.touch(File.join(@home, 'teimoso'))
    assert_match(/Outra regra/, call('password-login', { id: id, enabled: false })['error'])
    refute_path_exists rule
    File.delete(File.join(@home, 'teimoso'))

    File.write(File.join(ssh, 'sshd_config'), "PasswordAuthentication yes\n")
    assert_match(/sshd_config\.d/, call('password-login', { id: id, enabled: false })['error'])
    refute_path_exists rule
  ensure
    ENV.delete('RUBRA_TEST_SSH_DIRECTORY')
  end

  def test_password_login_needs_administrator_rights
    id = save(user: 'operador')['id']
    stand_in('sudo', 'exit 1')
    assert call('security', { id: id })['value']['limited']
    assert_match(/sudo/, call('password-login', { id: id, enabled: false })['error'])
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
