# Rubra VPS: Background checks that warn the user when something goes wrong on a machine.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

# Keeps one light SSH session per machine and prints a JSON line whenever an alert starts or ends.
# It only reads the VPS.
class Watchdog
  INTERVAL = 60
  STALL = 150
  # A machine that stays unreachable this long is reported.
  OFFLINE = 120
  MARK = 'rubra:'.freeze
  DISK = [0.9, 0.85].freeze
  MEMORY = [0.1, 0.15].freeze
  # Memory may run out for a moment during a build; only a lasting shortage is reported.
  MEMORY_SAMPLES = 3

  SCRIPT = <<~SH.freeze
    limit() { if command -v timeout >/dev/null; then timeout 20 "$@"; else "$@"; fi; }
    while :; do
      echo #{MARK}memory
      grep -E '^(MemTotal|MemAvailable):' /proc/meminfo
      echo #{MARK}disk
      LC_ALL=C df -Pk / | tail -n 1
      echo #{MARK}containers
      command -v docker >/dev/null && limit docker ps -a --format '{{.Names}}\t{{.State}}'
      echo #{MARK}services
      command -v systemctl >/dev/null && limit systemctl list-units --type=service --state=failed --plain --no-legend --no-pager
      echo #{MARK}end || exit
      sleep #{INTERVAL}
    done
  SH

  def initialize(machines)
    @machines = machines.select { |machine| machine['private_key'] }
    @output = Mutex.new
  end

  def run
    STDOUT.sync = true
    # The app holds stdin open, so this process never outlives it.
    Thread.new { STDIN.read; exit!(0) }
    @machines.map { |machine| Thread.new { watch(machine) } }.each(&:join)
    # Ending here would make the app start again and repeat a refused login.
    sleep
  end

  # Turns samples into alerts. Kept apart from SSH so that it can be tested alone.
  class Judge
    def initialize(&report)
      @report = report
      @active = {}
      @known = nil
      @short = 0
      @failing = nil
    end

    def sample(values, now = Remote.clock)
      @failing = nil
      toggle('offline', false)
      toggle('access', false)
      disk(values[:disk])
      memory(values[:memory])
      changes('container', values[:containers]&.select { |_, state| state == 'running' }&.keys, values[:containers]&.keys)
      changes('service', nil, nil, values[:services])
      now
    end

    def failure(message, refused:, now: Remote.clock)
      return toggle('access', true, detail: message) if refused

      @failing ||= now
      toggle('offline', true, detail: message) if now - @failing >= OFFLINE
    end

    private

    def disk(ratio)
      return unless ratio

      level = @active.key?('disk') ? DISK[1] : DISK[0]
      toggle('disk', ratio >= level, value: ratio.round(3))
    end

    def memory(ratio)
      return unless ratio

      @short = ratio < MEMORY[0] ? @short + 1 : 0
      on = @active.key?('memory') ? ratio < MEMORY[1] : @short >= MEMORY_SAMPLES
      toggle('memory', on, value: ratio.round(3))
    end

    # Containers alert when they stop running; services alert when they fail. What was already wrong when
    # the watch began stays quiet, so the user is told about changes and not about old problems.
    def changes(kind, running, present, failed = nil)
      @known ||= {}
      if kind == 'container'
        return unless running

        stopped = present - running
        before = @known[kind]
        @known[kind] = running
        return unless before

        (before & stopped).each { |name| toggle("#{kind}:#{name}", true, kind: kind, name: name) }
        each_active(kind) { |name| toggle("#{kind}:#{name}", false) unless stopped.include?(name) }
      else
        return unless failed

        before = @known[kind]
        @known[kind] = failed
        return unless before

        (failed - before).each { |name| toggle("#{kind}:#{name}", true, kind: kind, name: name) }
        each_active(kind) { |name| toggle("#{kind}:#{name}", false) unless failed.include?(name) }
      end
    end

    def each_active(kind, &block)
      @active.keys.filter_map { |key| key.delete_prefix("#{kind}:") if key.start_with?("#{kind}:") }.each(&block)
    end

    def toggle(key, on, **details)
      return if on == @active.key?(key)

      on ? @active[key] = true : @active.delete(key)
      @report.call(key: key, active: on, **details)
    end
  end

  private

  def watch(machine)
    judge = Judge.new { |alert| report(machine, alert) }
    failures = 0
    loop do
      receiver = Remote.splitter(/^#{MARK}end\n/, 1_048_576) do |text, _|
        failures = 0
        judge.sample(values(text))
      end
      Remote.with_key(machine) do |session|
        command, input, = Remote.privileged(session, machine, SCRIPT)
        Remote.stream(session, command, stall: STALL, input: input, &receiver)
      end
      raise OperationError, 'A conexão SSH foi interrompida.'
    rescue AccessDenied, IdentityChanged => error
      # Repeating a refused login could get the user blocked by the server.
      return judge.failure(error.message, refused: true)
    rescue OperationError => error
      judge.failure(error.message, refused: false)
      sleep Remote::RETRY[[failures, Remote::RETRY.length - 1].min]
      failures += 1
    end
  end

  def values(text)
    parts = text.dup.force_encoding(Encoding::UTF_8).scrub('?').split(/^#{MARK}(\w+)\n/).drop(1).each_slice(2).to_h { |name, body| [name, body.to_s] }
    memory = parts['memory'].to_s.scan(/^(\w+):\s+(\d+) kB/).to_h { |name, value| [name, value.to_i] }
    { memory: memory['MemTotal'].to_i.positive? ? memory['MemAvailable'].to_i.fdiv(memory['MemTotal']) : nil,
      disk: disk_ratio(parts['disk']), containers: containers(parts['containers']), services: services(parts['services']) }
  end

  def disk_ratio(text)
    fields = text.to_s.split
    used = fields[2].to_i
    total = used + fields[3].to_i
    fields.length == 6 && total.positive? ? used.fdiv(total) : nil
  end

  def containers(text)
    # An empty answer may be a failure of docker itself, which must not look like every container stopping.
    found = text.to_s.lines(chomp: true).to_h { |line| line.split("\t", 2) }.reject { |name, state| name.to_s.empty? || state.nil? }
    found.empty? ? nil : found
  end

  def services(text)
    text.to_s.lines.filter_map { |line| line.split.first&.delete_prefix('●') }.reject(&:empty?)
  end

  def report(machine, alert)
    @output.synchronize { puts JSON.generate(id: machine['id'], name: machine['name'], **alert) }
  end
end
