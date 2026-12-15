# Rubra VPS: Command-line backend and MCP server.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'json'

class OperationError < StandardError; end
class AccessDenied < OperationError; end

require_relative 'vault'
require_relative 'remote'
require_relative 'machines'

CHECKS = {
  'availability' => 'true',
  'disk' => 'LC_ALL=C df -Pk /',
  'resources' => 'cat /proc/loadavg /proc/uptime && grep -c ^processor /proc/cpuinfo && ' \
                 'grep -E "^(MemTotal|MemAvailable|SwapTotal|SwapFree):" /proc/meminfo && LC_ALL=C df -Pk /'
}.freeze

def disk(line)
  fields = line.to_s.split
  unless fields.length == 6 && fields.last == '/' && fields[1, 3].all? { |field| field.match?(/\A\d{1,18}\z/) }
    raise OperationError, 'Resposta de disco inválida.'
  end
  { 'totalKiB' => fields[1].to_i, 'usedKiB' => fields[2].to_i, 'availableKiB' => fields[3].to_i }
end

def check(machine, operation)
  command = CHECKS.fetch(operation) { raise OperationError, 'Consulta desconhecida.' }
  result = Remote.with_key(machine) { |session| Remote.run(session, Remote.shell(command), timeout: 15) }
  raise OperationError, 'A consulta falhou na VPS.' unless result['exit_code'] == 0
  return { 'reachable' => true } if operation == 'availability'

  return disk(result['stdout'].lines(chomp: true).last) if operation == 'disk'

  resources(result['stdout'])
end

def resources(output)
  lines = output.lines(chomp: true)
  memory = lines.filter_map { |line| line.match(/\A(\w+):\s+(\d+) kB/)&.captures }.to_h
  {
    'load' => lines[0].split.first(3).map(&:to_f), 'uptimeSeconds' => lines[1].to_i, 'cpus' => lines[2].to_i,
    'memoryKiB' => { 'total' => memory['MemTotal'].to_i, 'available' => memory['MemAvailable'].to_i },
    'swapKiB' => { 'total' => memory['SwapTotal'].to_i, 'free' => memory['SwapFree'].to_i },
    'disk' => disk(lines.last)
  }
end

# The interface shows metrics when the system has them; a login without /proc is still a success.
def probe(machine)
  Remote.with_key(machine) do |session|
    result = Remote.run(session, Remote.shell(CHECKS['resources']), timeout: 15)
    metrics = begin
      result['exit_code'] == 0 ? resources(result['stdout']) : {}
    rescue OperationError
      {}
    end
    { 'reachable' => true }.merge(metrics)
  end
end

def tool(name, description, properties, required, read_only:)
  { name: name, description: description,
    inputSchema: { type: 'object', properties: properties, required: required, additionalProperties: false },
    annotations: { readOnlyHint: read_only, destructiveHint: !read_only, openWorldHint: true } }
end

ID = { type: 'string', description: 'ID retornado por listar_vps.' }.freeze
SECONDS = { type: 'integer', minimum: 1, maximum: 600 }.freeze
IGNORED = %w[node_modules .git].freeze

TOOLS = [
  tool('listar_vps',
       'Lista as VPS que o usuário autorizou no Rubra. Com acesso "read" há só consultas; com "full", também comandos e envio de arquivos.',
       {}, [], read_only: true),
  tool('consultar_vps',
       'Consulta uma VPS: availability (SSH responde), disk (partição raiz) ou resources (carga, CPU, memória, swap, uptime e disco).',
       { id: ID, consulta: { type: 'string', enum: CHECKS.keys } }, %w[id consulta], read_only: true),
  tool('executar_comando',
       'Executa um comando de shell em uma VPS com acesso "full" e retorna exit_code, stdout e stderr. ' \
       'Cada chamada abre uma sessão nova e não interativa: use cd e variáveis no próprio comando. ' \
       'Para tarefas longas, rode em segundo plano (nohup, systemd) e acompanhe pelo log.',
       { id: ID, comando: { type: 'string' },
         sudo: { type: 'boolean', description: 'Executa como root. O Rubra fornece a senha; nunca a peça ao usuário.' },
         tempo_limite: SECONDS.merge(description: 'Segundos. Padrão: 50.') }, %w[id comando], read_only: false),
  tool('enviar_arquivos',
       'Envia um arquivo ou o conteúdo de uma pasta do computador local para uma VPS com acesso "full". ' \
       'Sobrescreve arquivos de mesmo nome e não apaga os demais.',
       { id: ID, origem: { type: 'string', description: 'Caminho local absoluto.' },
         destino: { type: 'string', description: 'Caminho absoluto na VPS. Para pasta, é o diretório que receberá o conteúdo.' },
         ignorar: { type: 'array', items: { type: 'string' },
                    description: 'Padrões ignorados ao enviar pastas. Padrão: node_modules e .git.' },
         tempo_limite: SECONDS.merge(description: 'Segundos. Padrão: 300.') }, %w[id origem destino], read_only: false)
].freeze

def valid_argument?(schema, value)
  case schema[:type]
  when 'string' then value.is_a?(String) && !value.empty? && (!schema[:enum] || schema[:enum].include?(value))
  when 'boolean' then [true, false].include?(value)
  when 'integer' then value.is_a?(Integer) && value.between?(schema[:minimum], schema[:maximum])
  when 'array' then value.is_a?(Array) && value.all? { |item| item.is_a?(String) && !item.empty? }
  end
end

def validated_arguments(definition, arguments)
  schema = definition[:inputSchema]
  valid = arguments.is_a?(Hash) && (schema[:required] - arguments.keys).empty? && arguments.all? do |key, value|
    property = schema[:properties][key.to_sym]
    property && valid_argument?(property, value)
  end
  raise OperationError, 'Argumentos inválidos.' unless valid

  arguments
end

def tool_call(machines, params)
  definition = TOOLS.find { |entry| entry[:name] == params['name'] }
  raise OperationError, 'Ferramenta desconhecida.' unless definition

  arguments = validated_arguments(definition, params['arguments'] || {})
  # Read on every call so that a permission change applies immediately.
  allowed = machines.all.select { |machine| machine['access'] != 'none' && machine['private_key'] }
  if definition[:name] == 'listar_vps'
    return content(allowed.map { |entry| { id: entry['id'], name: entry['name'], usuario: entry['user'], acesso: entry['access'] } })
  end

  machine = allowed.find { |entry| entry['id'] == arguments['id'] }
  raise OperationError, 'VPS indisponível para esta integração.' unless machine
  if !definition[:annotations][:readOnlyHint] && machine['access'] != 'full'
    raise OperationError, 'Esta VPS permite apenas consultas. O usuário pode liberar o acesso total no Rubra.'
  end

  content(case definition[:name]
          when 'consultar_vps' then check(machine, arguments['consulta'])
          when 'executar_comando'
            Remote.execute(machine, arguments['comando'], sudo: arguments['sudo'] == true,
                                                          timeout: arguments['tempo_limite'] || 50)
          when 'enviar_arquivos'
            Remote.upload(machine, arguments['origem'], arguments['destino'],
                          exclude: arguments['ignorar'] || IGNORED, timeout: arguments['tempo_limite'] || 300)
          end)
rescue OperationError => error
  { isError: true, content: [{ type: 'text', text: error.message }] }
end

def content(result)
  { content: [{ type: 'text', text: JSON.generate(result) }] }
end

REQUEST_LIMIT = 1_048_576

def serve(machines)
  STDOUT.sync = true
  while (line = STDIN.gets(REQUEST_LIMIT + 1))
    break if line.bytesize > REQUEST_LIMIT

    begin
      request = JSON.parse(line)
      next unless request.is_a?(Hash) && request['jsonrpc'] == '2.0' && request.key?('id')

      params = request['params'] || {}
      case request['method']
      when 'initialize'
        versions = %w[2025-11-25 2025-06-18 2025-03-26 2024-11-05]
        version = params['protocolVersion']
        result = { protocolVersion: versions.include?(version) ? version : versions.first,
                   capabilities: { tools: {} }, serverInfo: { name: 'rubra-vps', version: '0.3.0' } }
      when 'ping'
        result = {}
      when 'tools/list'
        result = { tools: TOOLS }
      when 'tools/call'
        result = tool_call(machines, params)
      else
        puts JSON.generate(jsonrpc: '2.0', id: request['id'], error: { code: -32601, message: 'Method not found' })
        next
      end
      puts JSON.generate(jsonrpc: '2.0', id: request['id'], result: result)
    rescue JSON::ParserError
      puts JSON.generate(jsonrpc: '2.0', id: nil, error: { code: -32700, message: 'Parse error' })
    rescue StandardError
      puts JSON.generate(jsonrpc: '2.0', id: request['id'], error: { code: -32603, message: 'Internal error' })
    end
  end
end

[STDIN, STDOUT].each { |stream| stream.set_encoding(Encoding::UTF_8) }
action, directory = ARGV
begin
  machines = Machines.new(directory)
  if action == 'mcp'
    serve(machines)
  else
    # Input arrives through stdin because command lines are visible to other processes.
    input = JSON.parse(STDIN.read)
    result = case action
             when 'list' then machines.all.map { |machine| machines.visible(machine) }
             when 'save' then machines.save(input) { |step| STDERR.puts "step:#{step}" }
             when 'remove' then machines.remove(input)
             when 'probe' then probe(machines.find(input))
             end
    puts JSON.generate(value: result)
  end
rescue OperationError => error
  abort error.message if action == 'mcp'
  puts JSON.generate(error: error.message)
end
