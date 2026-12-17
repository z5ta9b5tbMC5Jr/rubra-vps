# Rubra VPS: Interactive terminal.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Connects a remote shell to the app. Both sides exchange JSON lines.
class Terminal
  def initialize(machine)
    @machine = machine
    @input = Queue.new
  end

  def run(size)
    STDOUT.sync = true
    listen
    Remote.with_key(@machine) do |session|
      finished = false
      shell = nil
      session.open_channel do |channel|
        channel.on_close { finished = true }
        channel.on_data { |_, data| show(data) }
        channel.on_extended_data { |_, _, data| show(data) }
        channel.request_pty(term: 'xterm-256color', chars_wide: dimension(size['cols']), chars_high: dimension(size['rows']))
        channel.send_channel_request('shell') do |active, accepted|
          raise OperationError, 'A VPS não abriu o terminal.' unless accepted

          shell = active
          report(open: true)
        end
      end
      session.loop(0.015) do
        deliver(shell) while shell && !finished && !@input.empty?
        !finished
      end
    end
    report(closed: true)
  end

  private

  # The app closes stdin to end the terminal.
  def listen
    Thread.new do
      while (line = STDIN.gets)
        @input << JSON.parse(line)
      end
      exit!(0)
    end
  end

  def deliver(shell)
    message = @input.pop
    if message['data']
      shell.send_data(message['data'])
    else
      shell.send_channel_request('window-change', :long, dimension(message['cols']), :long, dimension(message['rows']), :long, 0, :long, 0)
    end
  end

  def dimension(value)
    value.to_i.clamp(2, 1000)
  end

  # Base64 keeps characters that arrive split between two packets.
  def show(data)
    report(data: [data].pack('m0'))
  end

  def report(**content)
    puts JSON.generate(id: @machine['id'], **content)
  end
end
