# Rubra VPS: Command-line backend and MCP server.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'json'

class OperationError < StandardError; end
class AccessDenied < OperationError; end
class IdentityChanged < OperationError; end

require_relative 'vault'
require_relative 'remote'
require_relative 'machines'
require_relative 'history'
require_relative 'gateway'

CHECKS = {
  'availability' => 'true',
  'disk' => 'LC_ALL=C df -Pk /',
  'resources' => 'cat /proc/loadavg /proc/uptime && grep -c ^processor /proc/cpuinfo && ' \
                 'grep -E "^(MemTotal|MemAvailable|SwapTotal|SwapFree):" /proc/meminfo && LC_ALL=C df -Pk /'
}.freeze

require_relative 'metrics'
require_relative 'explorer'
require_relative 'sites'
require_relative 'terminal'
require_relative 'watchdog'
require_relative 'files'
require_relative 'security'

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
       'Lista as VPS que o usuário autorizou no Rubra. acesso "read" permite só consultas; "ask" permite comandos e envios ' \
       'que o usuário aprova no aplicativo; "full" permite tudo sem aprovação.',
       {}, [], read_only: true),
  tool('consultar_vps',
       'Consulta uma VPS: availability (SSH responde), disk (partição raiz) ou resources (carga, CPU, memória, swap, uptime e disco).',
       { id: ID, consulta: { type: 'string', enum: CHECKS.keys } }, %w[id consulta], read_only: true),
  tool('executar_comando',
       'Executa um comando de shell em uma VPS com acesso "full" ou "ask" e retorna exit_code, stdout e stderr. ' \
       'Cada chamada abre uma sessão nova e não interativa: use cd e variáveis no próprio comando. ' \
       'Para tarefas longas, rode em segundo plano (nohup, systemd) e acompanhe pelo log.',
       { id: ID, comando: { type: 'string' },
         sudo: { type: 'boolean', description: 'Executa como root. O Rubra fornece a senha; nunca a peça ao usuário.' },
         tempo_limite: SECONDS.merge(description: 'Segundos. Padrão: 50.') }, %w[id comando], read_only: false),
  tool('editar_arquivo',
       'Cria ou substitui um arquivo de texto (até 1 MB) em uma VPS com acesso "full" ou "ask", como root quando possível. ' \
       'Antes de gravar, o Rubra guarda a versão anterior e o usuário pode desfazer a alteração pelo histórico. ' \
       'Prefira esta ferramenta a executar_comando para mudar arquivos de configuração (Nginx, docker-compose, .env, systemd). ' \
       'Envie o conteúdo completo do arquivo; leia-o antes com executar_comando (cat).',
       { id: ID, caminho: { type: 'string', description: 'Caminho absoluto do arquivo na VPS.' },
         conteudo: { type: 'string', description: 'Conteúdo completo do arquivo.' } }, %w[id caminho conteudo], read_only: false),
  tool('enviar_arquivos',
       'Envia um arquivo ou o conteúdo de uma pasta do computador local para uma VPS com acesso "full" ou "ask". ' \
       'Sobrescreve arquivos de mesmo nome e não apaga os demais.',
       { id: ID, origem: { type: 'string', description: 'Caminho local absoluto.' },
         destino: { type: 'string', description: 'Caminho absoluto na VPS. Para pasta, é o diretório que receberá o conteúdo.' },
         ignorar: { type: 'array', items: { type: 'string' },
                    description: 'Padrões ignorados ao enviar pastas. Padrão: node_modules e .git.' },
         tempo_limite: SECONDS.merge(description: 'Segundos. Padrão: 300.') }, %w[id origem destino], read_only: false),
  tool('continuar_pedido',
       'Continua um pedido que depende da aprovação do usuário: aguarda a resposta e executa o que foi aprovado. ' \
       'Use quando outra ferramenta retornar um campo "pedido".',
       { pedido: { type: 'string', description: 'Valor do campo "pedido".' } }, %w[pedido], read_only: false)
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

def tool_call(gateway, params)
  definition = TOOLS.find { |entry| entry[:name] == params['name'] }
  raise OperationError, 'Ferramenta desconhecida.' unless definition

  arguments = validated_arguments(definition, params['arguments'] || {})
  content(case definition[:name]
          when 'listar_vps'
            gateway.allowed.map { |entry| { id: entry['id'], name: entry['name'], usuario: entry['user'], acesso: entry['access'] } }
          when 'consultar_vps' then check(gateway.machine(arguments['id']), arguments['consulta'])
          when 'continuar_pedido' then gateway.wait(arguments['pedido'])
          else gateway.submit(definition[:name], arguments)
          end)
rescue OperationError => error
  { isError: true, content: [{ type: 'text', text: error.message }] }
end

# Answers a pending request from the app, optionally skipping the next approvals for some minutes.
def decide(machines, history, input)
  event = history.find(input['id'])
  approve = input['approve'] == true
  unless event && history.move(event['id'], 'pending', approve ? 'approved' : 'denied')
    raise OperationError, 'Este pedido expirou ou já foi respondido.'
  end

  history.close(event['id'], 'denied') unless approve
  machines.grant(event['machineId'], input['minutes'].clamp(1, 60)) if approve && input['minutes'].is_a?(Integer)
  true
end

COMMAND_LIMIT = 100_000
COMMAND_TIMEOUT = 600

# Runs a command the user typed in the app on one machine. The app calls it once per chosen machine.
# It goes to the history like the assistants' commands, so everything done on a VPS stays in one place.
def run_command(machines, history, input)
  command = input['command']
  raise OperationError, 'Digite um comando.' unless command.is_a?(String) && !command.strip.empty? && command.bytesize <= COMMAND_LIMIT

  machine = machines.find(input['id'])
  raise OperationError, 'Esta máquina ainda não tem a chave do Rubra. Edite o cadastro para concluir.' unless machine['private_key']

  sudo = input['sudo'] == true
  id = history.add('running', machine, 'Rubra', 'executar_comando', { 'comando' => command, 'sudo' => sudo })
  begin
    result = Remote.execute(machine, command, sudo: sudo, timeout: COMMAND_TIMEOUT)
  rescue StandardError => error
    history.close(id, 'failed', machine, error: error.is_a?(OperationError) ? error.message : 'Falha interna.')
    raise
  end
  history.close(id, 'done', machine, exitCode: result['exit_code'], timedOut: result['timed_out'] == true)
  result
end

# Puts back the file an assistant changed, from the copy kept in the history.
def undo(machines, history, id)
  event = history.find(id)
  backup = event && event['status'] == 'done' && !event['undoneAt'] && history.backup(id)
  raise OperationError, 'Não há cópia para desfazer esta alteração.' unless backup

  Files.new(machines.find(event['machineId'])).restore(backup)
  history.drop_backup(id)
  history.annotate(id, undoneAt: Time.now.to_i)
  true
end

def content(result)
  { content: [{ type: 'text', text: JSON.generate(result) }] }
end

REQUEST_LIMIT = 1_048_576

def serve(gateway)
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
                   capabilities: { tools: {} }, serverInfo: { name: 'rubra-vps', version: '0.11.0' } }
        name = params.dig('clientInfo', 'name')
        gateway.client = name[0, 60] if name.is_a?(String) && !name.empty?
      when 'ping'
        result = {}
      when 'tools/list'
        result = { tools: TOOLS }
      when 'tools/call'
        result = tool_call(gateway, params)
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
  history = History.new(directory)
  case action
  when 'mcp' then serve(Gateway.new(directory, machines, history))
  when 'inbox' then Inbox.new(directory, history).run
  when 'watch' then LiveMetrics.new(machines.all).run
  when 'alerts' then Watchdog.new(machines.all).run
  when 'overview', 'logs', 'terminal'
    # The first line says what to open. The app keeps stdin open after it.
    input = JSON.parse(STDIN.gets)
    begin
      machine = machines.find(input['id'])
      case action
      when 'overview' then Explorer.new(machine).overview
      when 'logs' then Explorer.new(machine).logs(input['kind'], input['name'])
      else Terminal.new(machine).run(input)
      end
    rescue OperationError => error
      STDOUT.puts JSON.generate(id: input['id'], error: error.message)
    end
  else
    # Input arrives through stdin because command lines are visible to other processes.
    input = JSON.parse(STDIN.read)
    result = case action
             when 'list' then machines.all.map { |machine| machines.visible(machine) }
             when 'save' then machines.save(input) { |step| STDERR.puts "step:#{step}" }
             when 'remove' then machines.remove(input)
             when 'decide' then decide(machines, history, input)
             when 'undo' then undo(machines, history, input['id'])
             when 'run-command' then run_command(machines, history, input)
             when 'restart' then Explorer.new(machines.find(input['id'])).restart(input['kind'], input['name'])
             when 'clear-history' then history.clear
             when 'files' then Files.new(machines.find(input['id'])).call(input)
             when 'security' then Security.new(machines.find(input['id'])).status
             when 'password-login' then Security.new(machines.find(input['id'])).password_login(input['enabled'] == true)
             end
    puts JSON.generate(value: result)
  end
rescue OperationError => error
  abort error.message if action == 'mcp'
  puts JSON.generate(error: error.message)
end
