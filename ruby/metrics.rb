# Rubra VPS: Live metrics for the interface.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Keeps one SSH session per machine and prints a JSON line for every sample.
class LiveMetrics
  INTERVAL = 2
  STALL = 12
  RETRY = [5, 10, 20, 30].freeze
  MARK = 'rubra:'.freeze
  # The remote loop ends by itself on the first write after the connection closes.
  SCRIPT = "pause=1; while :; do if head -n 1 /proc/stat && #{CHECKS['resources']}; " \
           "then echo #{MARK}ok; else echo #{MARK}none; fi; sleep $pause; pause=#{INTERVAL}; done".freeze

  def initialize(machines)
    @machines = machines.select { |machine| machine['private_key'] }
    @output = Mutex.new
  end

  def run
    STDOUT.sync = true
    # The app holds stdin open, so this process never outlives it.
    Thread.new { STDIN.read; exit!(0) }
    @machines.map { |machine| Thread.new { follow(machine) } }.each(&:join)
  end

  private

  def follow(machine)
    failures = 0
    loop do
      previous = nil
      Remote.follow(machine, Remote.shell(SCRIPT), /^#{MARK}(ok|none)\n/, stall: STALL) do |sample, status|
        failures = 0
        cpu = status == 'ok' ? cpu_times(sample) : nil
        # CPU usage is a difference, so the first sample only sets the starting point.
        report(machine, data: metrics(sample, previous, cpu)) if previous || cpu.nil?
        previous = cpu
      end
    rescue AccessDenied, IdentityChanged => error
      # Repeating a refused login could get the user blocked by the server.
      return report(machine, error: error.message)
    rescue OperationError => error
      report(machine, error: error.message)
      sleep RETRY[[failures, RETRY.length - 1].min]
      failures += 1
    end
  end

  def metrics(sample, previous, cpu)
    return { 'reachable' => true } unless cpu

    total = cpu[:total] - previous[:total]
    usage = total.positive? ? 1 - (cpu[:idle] - previous[:idle]).fdiv(total) : 0
    resources(sample.lines.drop(1).join).merge('reachable' => true, 'cpuUsage' => usage.clamp(0, 1).round(4))
  rescue OperationError
    { 'reachable' => true }
  end

  # user nice system idle iowait irq softirq steal; guest time is already part of user.
  def cpu_times(sample)
    times = sample.lines.first.to_s.split.drop(1).first(8).map(&:to_i)
    times.length >= 4 ? { total: times.sum, idle: times[3] + times[4].to_i } : nil
  end

  def report(machine, **content)
    @output.synchronize { puts JSON.generate(id: machine['id'], **content) }
  end
end
