# Rubra VPS: Runs what the assistants ask for, according to each machine's permission.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Every change to a VPS goes through here, so that it is authorized and recorded.
class Gateway
  # Some MCP clients give up after 60 seconds, so no call waits or runs past this by default.
  CALL_BUDGET = 55
  WAIT = 45
  DEFAULT_TIMEOUT = { 'executar_comando' => 50, 'enviar_arquivos' => 300, 'editar_arquivo' => 50 }.freeze

  attr_accessor :client

  def initialize(directory, machines, history)
    @directory = directory
    @machines = machines
    @history = history
    @client = 'MCP'
  end

  # Read on every call so that a permission change applies immediately.
  def allowed
    @machines.all.select { |machine| machine['access'] != 'none' && machine['private_key'] }
  end

  def machine(id)
    allowed.find { |entry| entry['id'] == id } || raise(OperationError, 'VPS indisponível para esta integração.')
  end

  def submit(tool, arguments)
    target = machine(arguments['id'])
    case target['access']
    when 'read'
      raise OperationError, 'Esta VPS permite apenas consultas. O usuário pode liberar mais acesso no Rubra.'
    when 'ask'
      return wait(@history.add('pending', target, @client, tool, arguments)) if needs_approval?(target)
    end
    perform(@history.add('running', target, @client, tool, arguments), target, tool, arguments)
  end

  # Waits for the user, then runs the stored request while the assistant is still listening.
  def wait(id)
    started = clock
    loop do
      event = @history.find(id) || raise(OperationError, 'Pedido não encontrado.')
      case event['status']
      when 'approved'
        arguments = event['arguments']
        limit = arguments['tempo_limite'] || DEFAULT_TIMEOUT.fetch(event['tool'])
        return answer(id, 'aprovado', 'Aprovado. Chame continuar_pedido agora para executar.') if clock - started > 5 && clock - started + limit > CALL_BUDGET

        return run_approved(event)
      when 'denied' then raise OperationError, 'O usuário recusou este pedido. Não tente contornar a recusa; pergunte como prosseguir.'
      when 'expired' then raise OperationError, 'O pedido expirou sem resposta do usuário.'
      when 'pending'
        if clock - started > WAIT
          return answer(id, 'aguardando_aprovacao', 'O usuário ainda não respondeu. Chame continuar_pedido para seguir aguardando.')
        end
      else raise OperationError, 'Este pedido já foi executado.'
      end
      sleep 0.3
    end
  end

  private

  def needs_approval?(target)
    return false if @machines.granted?(target)
    raise OperationError, 'Esta VPS exige aprovação. Peça ao usuário para abrir o Rubra VPS e tente de novo.' unless Inbox.open?(@directory)

    true
  end

  def run_approved(event)
    target = machine(event['machineId'])
    raise OperationError, 'Esta VPS permite apenas consultas. O usuário pode liberar mais acesso no Rubra.' if target['access'] == 'read'
    raise OperationError, 'Este pedido já foi executado.' unless @history.move(event['id'], 'approved', 'running')

    @history.scrub(event['id'], target)
    perform(event['id'], target, event['tool'], event['arguments'])
  end

  def perform(id, target, tool, arguments)
    limit = arguments['tempo_limite'] || DEFAULT_TIMEOUT.fetch(tool)
    case tool
    when 'executar_comando'
      result = Remote.execute(target, arguments['comando'], sudo: arguments['sudo'] == true, timeout: limit)
    when 'editar_arquivo'
      # The previous version stays on this computer, encrypted, for the undo button in the history.
      @history.keep_backup(id, Files.new(target).edit(arguments['caminho'], arguments['conteudo']))
      @history.close(id, 'done', target, exitCode: 0, undoable: true)
      return { 'salvo' => true, 'caminho' => arguments['caminho'], 'copia_anterior' => 'guardada no Rubra; o usuário pode desfazer' }
    else
      result = Remote.upload(target, arguments['origem'], arguments['destino'], exclude: arguments['ignorar'] || IGNORED, timeout: limit)
    end
    @history.close(id, 'done', target, exitCode: result['exit_code'], timedOut: result['timed_out'] == true)
    result
  rescue StandardError => error
    @history.close(id, 'failed', target, error: error.is_a?(OperationError) ? error.message : 'Falha interna.')
    raise
  end

  def answer(id, status, guidance)
    { 'status' => status, 'pedido' => id, 'orientacao' => guidance }
  end

  def clock
    Process.clock_gettime(Process::CLOCK_MONOTONIC)
  end
end
