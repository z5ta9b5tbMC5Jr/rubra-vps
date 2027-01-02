# Rubra VPS: What runs on a machine: containers, services, sites and ports.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Feeds the machine page. Prints one JSON line per update and never changes the VPS, except in `restart`.
class Explorer
  STALL = 60
  LOG_STALL = 20
  LIMIT = 8_388_608
  LOG_LINES = 300
  MARK = 'rubra:'.freeze
  NAMES = {
    'container' => /\A[a-z0-9][a-z0-9_.-]{0,254}\z/i,
    'service' => /\A[a-z0-9_][a-z0-9_.:@\\-]{0,250}\.service\z/i,
    # The user who runs the PM2 daemon, then the app name.
    'pm2' => %r{\A[a-z_][a-z0-9_.-]{0,31}\$?:[^\0\n/]{1,200}\z}i
  }.freeze
  # Each user has its own PM2 daemon, often with Node from nvm outside the PATH. The daemon shows both.
  PM2 = <<~'SH'.freeze
    pm2_as() {
      u=$1; shift
      pid=$(pgrep -u "$u" -f 'PM2 v[0-9.]+: God Daemon' | head -n 1)
      [ -n "$pid" ] || return 3
      home=$(ps -o args= -p "$pid" | sed -n 's/.*(\(.*\)).*/\1/p')
      node=$(readlink "/proc/$pid/exe")
      bin=$(dirname "$node")
      pm2="$bin/pm2"; [ -x "$pm2" ] || pm2=$(command -v pm2) || return 3
      if [ "$(id -u)" = 0 ] && [ "$u" != root ]; then
        $EXEC $RUN runuser -u "$u" -- env PM2_HOME="$home" PATH="$bin:$PATH" "$pm2" "$@"
      elif [ "$u" = "$(id -un)" ]; then
        PM2_HOME="$home" PATH="$bin:$PATH" $EXEC $RUN "$pm2" "$@"
      else
        return 3
      fi
    }
  SH
  # Units from distribution packages that people look for. The others are part of the system.
  KNOWN = /\A(nginx|apache2|httpd|caddy|traefik|haproxy|lighttpd|varnish|docker|podman|mysqld?|mariadb|postgresql.*|redis.*|valkey.*|
              mongod|memcached|rabbitmq-server|elasticsearch|php.*fpm|tomcat\d*|supervisor|fail2ban|ssh|sshd|cron|crond|
              postfix|dovecot|vsftpd|named|bind9|certbot|grafana-server|prometheus)\.service\z/x

  # Sites change rarely and reading them is heavier, so they come once per minute.
  # Configurations are read on the VPS and reduced here to names and destinations.
  SCRIPT = <<~'SH'.freeze
    exec </dev/null 2>/dev/null
    limit() { if command -v timeout >/dev/null; then timeout 10 "$@"; else "$@"; fi; }
    RUN=limit
    turn=0
    while :; do
      echo rubra:containers
      command -v docker >/dev/null && limit docker ps -a --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}\t{{.Label "com.docker.compose.project"}}\t{{.Label "com.docker.compose.service"}}'
      echo rubra:services
      command -v systemctl >/dev/null && limit systemctl show '*.service' --no-pager --property=Id,Description,LoadState,ActiveState,SubState,FragmentPath
      for u in $(ps -eo user:32=,args= | awk '/PM2 v[0-9.]+: God Daemon/ { print $1 }' | sort -u); do
        echo rubra:pm2
        echo "$u"
        pm2_as "$u" jlist
        echo
      done
      echo rubra:ports
      command -v ss >/dev/null && limit ss -tulnp | tail -n +2
      if [ $((turn % 12)) -eq 0 ]; then
        echo rubra:nginx
        command -v nginx >/dev/null && limit nginx -T
        echo
        echo rubra:apache
        for tool in apache2ctl apachectl httpd; do command -v $tool >/dev/null && limit $tool -S 2>&1 && break; done
        echo
        echo rubra:caddy
        if command -v curl >/dev/null; then limit curl -s http://127.0.0.1:2019/config/; else limit wget -qO- http://127.0.0.1:2019/config/; fi
        echo
        if command -v docker >/dev/null; then
          echo rubra:traefik
          limit docker ps -q | xargs docker inspect --format '{{$name := .Name}}{{range $key, $value := .Config.Labels}}{{$name}}{{"\t"}}{{$key}}={{$value}}{{"\n"}}{{end}}' | grep -F traefik.http.routers.
          for name in $(limit docker ps --filter publish=80 --filter publish=443 --format '{{.Names}}'); do
            echo rubra:nginx
            limit docker exec "$name" nginx -T
            echo
            echo rubra:caddy
            limit docker exec "$name" wget -qO- http://127.0.0.1:2019/config/
            echo
          done
        fi
      fi
      echo rubra:end || exit
      turn=$((turn + 1))
      sleep 5
    done
  SH

  def initialize(machine)
    @machine = machine
  end

  def overview
    start
    Remote.persist(->(message) { report(error: message) }) do |recovered|
      sites = []
      receiver = Remote.splitter(/^#{MARK}end\n/, LIMIT) do |sample, _|
        recovered.call
        sections = sections(sample)
        containers = containers(sections['containers'])
        sites = Sites.read(sections, containers) if sections.key?('nginx')
        report(data: { limited: @limited, containers: containers, services: services(sections['services']), pm2: pm2(sections['pm2']),
                       ports: ports(sections['ports'], containers), sites: sites })
      end
      as_root(PM2 + SCRIPT) { |session, command, input| Remote.stream(session, command, stall: STALL, input: input, &receiver) }
      raise OperationError, 'A conexão SSH foi interrompida.'
    end
    sleep
  end

  # Follows the log of one item. The text is shown to the user and not stored.
  def logs(kind, name)
    target = target(kind, name)
    start
    source = case kind
             when 'container' then "docker logs --tail #{LOG_LINES} -f #{target}"
             when 'pm2' then pm2_target(name) { |user, app| "EXEC=exec pm2_as #{user} logs #{app} --raw --lines #{LOG_LINES}" }
             else
               "journalctl -u #{target} -n #{LOG_LINES} -f --no-pager -o short-iso"
             end
    # The dots notice a closed connection; without them, a quiet log would keep running on the VPS.
    # They go on after the log ends, so the text stays on screen until the user leaves.
    runner = kind == 'pm2' ? "#{PM2}(" : '(exec '
    script = "exec </dev/null; trap '' PIPE; #{runner}#{source}) 2>&1 & while printf . >&2; do sleep 5; done; kill $! 2>/dev/null"
    Remote.persist(->(message) { report(kind: kind, name: name, error: message) }) do |recovered|
      report(kind: kind, name: name, started: true)
      as_root(script) do |session, command, input|
        pending = ''.b
        Remote.stream(session, command, stall: LOG_STALL, input: input) do |data|
          recovered.call
          pending << data
          # Cuts at a line so that no character is split.
          cut = pending.rindex("\n") || (pending.bytesize > 65_536 ? pending.bytesize - 1 : next)
          report(kind: kind, name: name, text: text(pending.slice!(0..cut)))
        end
      end
      raise OperationError, 'A conexão SSH foi interrompida.'
    end
    sleep
  end

  # Also starts what is stopped.
  def restart(kind, name)
    command = case kind
              when 'container' then "docker restart #{target(kind, name)}"
              when 'pm2' then PM2 + pm2_target(name) { |user, app| "pm2_as #{user} restart #{app}" }
              else "systemctl restart #{target(kind, name)}"
              end
    result = as_root(command) { |session, script, input| Remote.run(session, script, timeout: 75, input: input) }
    raise OperationError, 'O reinício está demorando. Confira o estado em alguns instantes.' if result['timed_out']

    { 'restarted' => result['exit_code'] == 0, 'detail' => result['stderr'].strip[0, 400] }
  end

  private

  def start
    STDOUT.sync = true
    # The app holds stdin open, so this process never outlives it.
    Thread.new { STDIN.read; exit!(0) }
  end

  # Falls back to the user's own permissions, which may show less.
  def as_root(script)
    Remote.with_key(@machine) do |session|
      command, input, @limited = Remote.privileged(session, @machine, script)
      yield session, command, input
    end
  end

  def target(kind, name)
    raise OperationError, 'Item inválido.' unless NAMES[kind] && name.is_a?(String) && name.match?(NAMES[kind])

    Shellwords.escape(name)
  end

  # Yields the user and the app name, each as its own shell word.
  def pm2_target(name)
    target('pm2', name)
    yield(*name.split(':', 2).map { |part| Shellwords.escape(part) })
  end

  def report(**content)
    puts JSON.generate(id: @machine['id'], **content)
  end

  def text(data)
    data.dup.force_encoding(Encoding::UTF_8).scrub('?')
  end

  # Containers repeat the sites sections, so each name holds a list of texts.
  def sections(sample)
    parts = text(sample).split(/^#{MARK}(\w+)\n/).drop(1)
    parts.each_slice(2).with_object({}) { |(name, content), all| (all[name] ||= []) << content.to_s }
  end

  def containers(texts)
    texts.to_a.join.lines(chomp: true).filter_map do |line|
      id, name, image, state, status, ports, project, service = line.split("\t", -1)
      next unless service

      { id: id, name: name.split(',').first, image: image, state: state, status: status, project: project, service: service,
        ports: ports.scan(/(?:(\S+):)?(\d+)->(\d+)\/(tcp|udp)/).map { |address, port, inner, protocol| { public: !loopback?(address.to_s), port: port.to_i, inner: inner.to_i, protocol: protocol } }
                    .uniq { |port| port.values_at(:port, :protocol) } }
    end.sort_by { |container| [container[:project], container[:name]] }
  end

  def services(texts)
    texts.to_a.join.split(/\n{2,}/).filter_map do |block|
      unit = block.lines(chomp: true).to_h { |line| line.split('=', 2).then { |key, value| [key, value.to_s] } }
      next unless unit['LoadState'] == 'loaded' && unit['Id'].to_s.match?(NAMES['service'])

      own = unit['FragmentPath'].start_with?('/etc/systemd/system/') || unit['Id'].match?(KNOWN)
      { name: unit['Id'], description: unit['Description'], state: unit['ActiveState'], detail: unit['SubState'], system: !own }
    end.sort_by { |service| service[:name].downcase }
  end

  # Instances of the same app share a name; only a summary leaves here, never the environment PM2 reports.
  def pm2(texts)
    texts.to_a.flat_map do |block|
      user, output = block.split("\n", 2)
      listing = output.to_s[output.to_s.index('[') || output.to_s.length..].to_s
      apps = begin
        JSON.parse(listing)
      rescue JSON::ParserError
        next []
      end
      next [] unless apps.is_a?(Array)

      apps.select { |app| app.is_a?(Hash) && app['name'].is_a?(String) }.group_by { |app| app['name'] }.map do |name, group|
        states = group.map { |app| app.dig('pm2_env', 'status').to_s }
        { name: name, user: user.strip, id: "#{user.strip}:#{name}", instances: group.length,
          state: states.include?('errored') ? 'errored' : states.include?('online') ? 'online' : states.first,
          restarts: group.sum { |app| app.dig('pm2_env', 'restart_time').to_i },
          memory: group.sum { |app| app.dig('monit', 'memory').to_i }, mode: group.first.dig('pm2_env', 'exec_mode').to_s.sub('_mode', '') }
      end
    end.select { |app| app[:id].match?(NAMES['pm2']) }.sort_by { |app| [app[:user], app[:name].downcase] }
  end

  def ports(texts, containers)
    published = containers.select { |container| container[:state] == 'running' }
                          .flat_map { |container| container[:ports].map { |port| [port.values_at(:protocol, :port), container[:name]] } }.to_h
    found = texts.to_a.join.lines.filter_map do |line|
      protocol, _state, _receive, _send, local, _peer, process = line.split(' ', 7)
      address, port = local.to_s.match(/\A(.*):(\d+)\z/)&.captures
      next unless port

      { protocol: protocol, port: port.to_i, public: !loopback?(address),
        owner: published[[protocol, port.to_i]] || process.to_s[/\(\("([^"]+)"/, 1] }
    end
    found.group_by { |entry| entry.values_at(:protocol, :port) }.map do |_, entries|
      entries.first.merge(public: entries.any? { |entry| entry[:public] }, owner: entries.filter_map { |entry| entry[:owner] }.first)
    end.sort_by { |entry| [entry[:public] ? 0 : 1, entry[:port], entry[:protocol]] }
  end

  def loopback?(address)
    address.delete('[]').match?(/\A(127\.|::1|::ffff:127\.)/)
  end
end
