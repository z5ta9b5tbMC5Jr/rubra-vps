# Rubra VPS: Finds the sites served by Nginx, Apache, Caddy and Traefik.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Reduces web server configurations to host names, HTTPS and destination.
module Sites
  HOST = /\A(?:\*\.)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\z/i

  module_function

  def read(sections, containers)
    found = { 'Nginx' => :nginx, 'Apache' => :apache, 'Caddy' => :caddy, 'Traefik' => :traefik }.flat_map do |server, reader|
      sections[reader.to_s].to_a.flat_map { |text| send(reader, text) }.map { |site| site.merge(server: server) }
    end
    found = found.select { |site| site[:host].match?(HOST) && site[:host] != 'localhost' && site[:host].match?(/[.]/) }
    found.group_by { |site| site[:host].downcase }.map do |host, entries|
      # With HTTPS, port 80 usually only redirects or renews the certificate.
      secure = entries.select { |entry| entry[:tls] }
      main = (secure.empty? ? entries : secure).then { |list| list.find { |entry| entry[:target] } || list.first }
      target = main[:target]
      { host: host, tls: entries.any? { |entry| entry[:tls] }, server: main[:server], target: target, container: container(target, containers) }
    end.sort_by { |site| site[:host] }
  end

  # The container behind an address such as 127.0.0.1:3000 or api:8000.
  def container(target, containers)
    host, port = target.to_s.match(%r{\A(?:\w+://)?([^/:]+)(?::(\d+))?})&.captures
    return unless host

    running = containers.select { |container| container[:state] == 'running' }
    matches = if host.match?(/\A(127\.|localhost\z|0\.0\.0\.0)/)
                running.select { |entry| entry[:ports].any? { |published| published[:port] == port.to_i } }
              else
                named = running.select { |entry| entry[:name] == host }
                named.empty? ? running.select { |entry| entry[:service] == host } : named
              end
    matches.first[:name] if matches.length == 1
  end

  def nginx(text)
    blocks = []
    upstreams = {}
    stack = []
    words = []
    text.gsub(/(^|\s)#.*$/, '\1').scan(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|(?:\$\{\w+\}|[^\s{};])+/) do |token|
      case token
      when '{'
        stack.push(words)
        blocks << { names: [], tls: false, targets: [] } if words == ['server']
        words = []
      when '}'
        stack.pop
        words = []
      when ';'
        directive(words, stack, blocks.last, upstreams)
        words = []
      else words << token.delete_prefix('"').delete_suffix('"')
      end
    end
    blocks.flat_map do |block|
      # Destinations with variables or of a few paths do not describe the site.
      targets = block[:targets].reject { |_, value| value.to_s.include?('$') }.uniq
      target = (targets.length == 1 ? targets.first : targets.select { |order, _| order < 2 }.min_by(&:first))&.last
      name = target.to_s[%r{\Ahttps?://([^/:]+)}, 1]
      target = upstreams[name] if upstreams[name]
      block[:names].map { |host| { host: host, tls: block[:tls], target: target } }
    end
  end

  # Prefers the destination of the whole site over the ones of specific paths.
  def directive(words, stack, block, upstreams)
    name, *values = words
    if stack.last&.first == 'upstream'
      upstreams[stack.last[1]] ||= values.first if name == 'server'
    elsif block && stack.include?(['server'])
      case name
      when 'server_name' then block[:names].concat(values)
      when 'listen' then block[:tls] ||= values.include?('ssl') || values.first.to_s.match?(/(\A|:)443\z/)
      when 'proxy_pass' then block[:targets] << [stack.last == %w[location /] ? 0 : 2, values.first]
      when 'root' then block[:targets] << [[['server'], %w[location /]].include?(stack.last) ? 1 : 2, values.first]
      end
    end
  end

  def apache(text)
    tls = false
    text.lines.filter_map do |line|
      case line
      when /\bport (\d+) namevhost (\S+)/, /:(\d+)\s+(\S+) \(/
        tls = Regexp.last_match(1) == '443'
        { host: Regexp.last_match(2), tls: tls }
      when /\A\s+alias (\S+)/ then { host: Regexp.last_match(1), tls: tls }
      end
    end
  end

  def caddy(text)
    servers = JSON.parse(text).dig('apps', 'http', 'servers')
    servers.values.flat_map do |server|
      tls = server['listen'].to_a.any? { |address| address.end_with?(':443') }
      server['routes'].to_a.flat_map do |route|
        hosts = route['match'].to_a.flat_map { |match| match['host'].to_a }
        target = destinations(route).min_by(&:first)&.last
        hosts.map { |host| { host: host, tls: tls, target: target } }
      end
    end
  rescue JSON::ParserError, NoMethodError, TypeError
    []
  end

  def destinations(route, depth = 0)
    depth += 1 if route['match'].to_a.any? { |match| match.key?('path') }
    route['handle'].to_a.flat_map do |handler|
      case handler['handler']
      when 'subroute' then handler['routes'].to_a.flat_map { |inner| destinations(inner, depth) }
      when 'reverse_proxy' then [[depth, handler.dig('upstreams', 0, 'dial')]]
      when 'file_server', 'vars' then handler['root'] ? [[depth + 10, handler['root']]] : []
      else []
      end
    end
  end

  def traefik(text)
    text.lines(chomp: true).map { |line| line.split("\t", 2) }.group_by(&:first).flat_map do |container, labels|
      labels = labels.map(&:last)
      tls = labels.any? { |label| label.match?(/\.tls(\.\w+)?=|entrypoints=.*(websecure|https)/i) }
      labels.grep(/\.rule=/).flat_map { |rule| rule.scan(/\bHost\(([^)]*)\)/).flatten }.flat_map { |list| list.scan(/[`"]([^`"]+)[`"]/).flatten }
            .map { |host| { host: host, tls: tls, target: container.delete_prefix('/') } }
    end
  end
end
