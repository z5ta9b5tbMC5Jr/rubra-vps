# Rubra VPS: Record of what the assistants did and of the requests awaiting approval.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'json'
require 'securerandom'
require 'sqlite3'

# Removes common credentials from text that stays in the history.
module Redaction
  MASK = '••••'.freeze
  LIMIT = 4_000
  NAME = /[\w-]*(?:passw(?:or)?d|senha|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|_pwd|_pass)[\w-]*/i
  VALUE = /"(?:\\.|[^"\\])*"|'[^']*'|[^\s;&|"']+/
  RULES = [
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\z)/m, MASK],
    [%r{(\w://[^\s:/@]*:)[^\s@]+(@)}, "\\1#{MASK}\\2"],
    [/\b(Bearer|Basic)\s+[\w.~+\/=-]{8,}/i, "\\1 #{MASK}"],
    [/(#{NAME}["']?\s*[=:]\s*)(?:#{VALUE})/, "\\1#{MASK}"],
    [/(--?#{NAME}\s+)(?:#{VALUE})/, "\\1#{MASK}"],
    [/(\b(?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump)\b[^\n;|&]*?\s-p)(?:#{VALUE})/, "\\1#{MASK}"],
    [/(\bsshpass\s+-p\s*)(?:#{VALUE})/, "\\1#{MASK}"],
    [/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{16,}|AKIA[0-9A-Z]{16}|xox[a-z]-[\w-]{10,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/, MASK]
  ].freeze

  module_function

  def clean(value, password = nil)
    case value
    when Hash then value.transform_values { |entry| clean(entry, password) }
    when Array then value.map { |entry| clean(entry, password) }
    when String
      text = password.to_s.length > 3 ? value.gsub(password, MASK) : value
      text = RULES.reduce(text) { |current, (pattern, replacement)| current.gsub(pattern, replacement) }
      text.length > LIMIT ? "#{text[0, LIMIT]}…" : text
    else value
    end
  end
end

# Rows are encrypted; only the order and the status stay readable, so that changes can be atomic.
class History
  KEPT = 1000
  SHOWN = 200
  EXPIRES_AFTER = 600
  # Longer than any approval wait plus the longest command.
  LOST_AFTER = 1800

  def initialize(directory)
    @directory = directory
    @database = SQLite3::Database.new(File.join(directory, 'profiles.sqlite3'))
    @database.busy_timeout(4000)
    @database.execute('PRAGMA secure_delete = ON')
    @database.execute(<<~SQL)
      CREATE TABLE IF NOT EXISTS events (
        position INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, status TEXT NOT NULL, data BLOB NOT NULL
      )
    SQL
    # What an assistant's file edit replaced, so the user can undo it. Kept only while the event is.
    @database.execute('CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY, data BLOB NOT NULL)')
    @decrypted = {}
  end

  def keep_backup(id, backup)
    @database.execute('INSERT OR REPLACE INTO backups (id, data) VALUES (?, ?)', [id, seal(backup)])
    @database.execute('DELETE FROM backups WHERE id NOT IN (SELECT id FROM events)')
  end

  def backup(id)
    data = @database.get_first_value('SELECT data FROM backups WHERE id=?', [id])
    data && JSON.parse(Vault.decrypt(data, @directory))
  end

  def drop_backup(id)
    @database.execute('DELETE FROM backups WHERE id=?', [id])
  end

  # Adds details to a finished event.
  def annotate(id, **details)
    record = find(id) or return
    @database.execute('UPDATE events SET data=? WHERE id=?', [seal(record.except('id', 'status').merge(details.transform_keys(&:to_s))), id])
  end

  # A pending request keeps its exact text, because that is what the user approves and what later runs.
  def add(status, machine, client, tool, arguments)
    id = SecureRandom.uuid
    details = arguments.reject { |key, _| key == 'id' }
    details = Redaction.clean(details, machine['password']) unless status == 'pending'
    record = { 'machineId' => machine['id'], 'machine' => machine['name'], 'client' => client, 'tool' => tool,
               'arguments' => details, 'createdAt' => now }
    @database.execute('INSERT INTO events (id, status, data) VALUES (?, ?, ?)', [id, status, seal(record)])
    @database.execute("DELETE FROM events WHERE position <= (SELECT max(position) FROM events) - ? AND status NOT IN ('pending', 'approved', 'running')", [KEPT])
    id
  end

  def find(id)
    row = @database.get_first_row('SELECT id, status, data FROM events WHERE id=?', [id])
    row && read(row)
  end

  # Only one caller can win each change of status.
  def move(id, from, to)
    @database.execute('UPDATE events SET status=? WHERE id=? AND status=?', [to, id, from])
    @database.changes == 1
  end

  # Stores the outcome and drops any credential that the request contained.
  def close(id, status, machine = nil, **details)
    record = find(id) or return
    record = record.except('id', 'status').merge(details.transform_keys(&:to_s), 'finishedAt' => now)
    record['arguments'] = Redaction.clean(record['arguments'], machine && machine['password'])
    @database.execute('UPDATE events SET status=?, data=? WHERE id=?', [status, seal(record), id])
  end

  def scrub(id, machine)
    record = find(id).except('id', 'status')
    record['arguments'] = Redaction.clean(record['arguments'], machine['password'])
    @database.execute('UPDATE events SET data=? WHERE id=?', [seal(record), id])
  end

  def expire
    @database.execute("SELECT id, status, data FROM events WHERE status IN ('pending', 'approved')").map { |row| read(row) }
             .select { |event| now - event['createdAt'] > EXPIRES_AFTER }
             .count { |event| move(event['id'], event['status'], 'expired') && close(event['id'], 'expired') } + interrupt
  end

  def recent
    rows = @database.execute(<<~SQL, [SHOWN])
      SELECT id, status, data FROM events
      WHERE status = 'pending' OR position > (SELECT max(position) FROM events) - ? ORDER BY position DESC
    SQL
    known = @decrypted
    @decrypted = {}
    rows.map do |row|
      record = @decrypted[row[2]] = known[row[2]] || JSON.parse(Vault.decrypt(row[2], @directory))
      record.merge('id' => row[0], 'status' => row[1])
    end
  end

  def clear
    @database.execute("DELETE FROM events WHERE status NOT IN ('pending', 'approved', 'running')")
    @database.execute('DELETE FROM backups WHERE id NOT IN (SELECT id FROM events)')
    true
  end

  # Changes whenever another process writes to the database.
  def version
    @database.get_first_value('PRAGMA data_version')
  end

  private

  # The assistant was closed while the command ran, so nobody recorded the result.
  def interrupt
    @database.execute("SELECT id, status, data FROM events WHERE status = 'running'").map { |row| read(row) }
             .select { |event| now - event['createdAt'] > LOST_AFTER }
             .count { |event| move(event['id'], 'running', 'failed') && close(event['id'], 'failed', error: 'O assistente foi fechado antes do resultado.') }
  end

  def now
    Time.now.to_i
  end

  def seal(record)
    SQLite3::Blob.new(Vault.encrypt(JSON.generate(record), @directory))
  end

  def read(row)
    JSON.parse(Vault.decrypt(row[2], @directory)).merge('id' => row[0], 'status' => row[1])
  end
end

# Streams the history to the app and marks it as open while the stream runs.
class Inbox
  LOCK = 'approver.lock'.freeze

  # The operating system releases the lock even if the app is killed.
  def self.open?(directory)
    File.open(File.join(directory, LOCK), File::RDWR | File::CREAT, 0o600) { |file| !file.flock(File::LOCK_EX | File::LOCK_NB) }
  end

  def initialize(directory, history)
    @directory = directory
    @history = history
  end

  def run
    STDOUT.sync = true
    Thread.new { STDIN.read; exit!(0) }
    File.open(File.join(@directory, LOCK), File::RDWR | File::CREAT, 0o600) do |file|
      file.flock(File::LOCK_EX)
      version = nil
      loop do
        expired = @history.expire
        current = @history.version
        puts JSON.generate(@history.recent) if current != version || expired.positive?
        version = current
        sleep 0.4
      end
    end
  end
end
