# Rubra VPS: Encrypted machine inventory stored in SQLite.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'fileutils'
require 'ipaddr'
require 'json'
require 'securerandom'
require 'sqlite3'

# Each row holds one encrypted JSON record: connection, credentials and permission.
class Machines
  ACCESS = %w[none read ask full].freeze
  VISIBLE = %w[id name host user port access].freeze

  def initialize(directory)
    @directory = directory
    FileUtils.mkdir_p(directory, mode: 0o700)
    @database = SQLite3::Database.new(File.join(directory, 'profiles.sqlite3'))
    @database.busy_timeout(4000)
    @database.execute('PRAGMA secure_delete = ON')
    @database.execute('CREATE TABLE IF NOT EXISTS machines (id TEXT PRIMARY KEY NOT NULL, data BLOB NOT NULL)')
    migrate if legacy?
  end

  def all
    @database.execute('SELECT data FROM machines').map { |row| JSON.parse(Vault.decrypt(row[0], @directory)) }
             .sort_by { |machine| [machine['name'].downcase, machine['id']] }
  end

  def find(id)
    all.find { |machine| machine['id'] == id } || raise(OperationError, 'Máquina não encontrada.')
  end

  # What the interface may see. Secrets never leave this process.
  def visible(machine)
    machine.slice(*VISIBLE).merge(
      'configured' => !machine['private_key'].nil?,
      'hasPassword' => !machine['password'].nil?,
      'fingerprint' => Remote.fingerprint(machine['host_key']),
      'allowUntil' => granted?(machine) ? machine['allow_until'] : nil
    )
  end

  def granted?(machine)
    machine['access'] == 'ask' && machine['allow_until'].to_i > Time.now.to_i
  end

  # Skips the approvals of one machine for a while. Saving the machine ends it.
  def grant(id, minutes)
    machine = find(id)
    store(machine.merge('allow_until' => Time.now.to_i + (minutes * 60))) if machine['access'] == 'ask'
  end

  # Yields each setup step when a connection is needed.
  def save(input, &progress)
    fields = validate(input)
    current = input['id'] ? find(input['id']) : { 'id' => SecureRandom.uuid }
    password = presence(input['password'])
    key = presence(input['key'])
    if key && !key.match?(/\A\s*-----BEGIN [A-Z ]*PRIVATE KEY-----/)
      raise OperationError, 'O arquivo escolhido não é uma chave privada SSH em formato OpenSSH ou PEM.'
    end

    moved = %w[host port].any? { |name| current[name] != fields[name] }
    changed = moved || current['user'] != fields['user']
    machine = current.merge(fields)
    machine.delete('allow_until')
    # Never offer a saved password or a pinned identity to a different address.
    machine.delete('host_key') if moved
    machine.delete('password') if changed
    machine['password'] = password if password

    # A machine from version 0.1 can still be renamed or blocked before it is configured.
    if password || key || (changed && (current['private_key'] || !input['id'])) ||
       (!machine['private_key'] && machine['access'] != 'none')
      if changed || !machine['private_key']
        machine.merge!(Remote.generate_key("rubra-vps-#{machine['id'][0, 8]}"))
      end
      machine['host_key'] = Remote.provision(machine, password: password, key: key, &progress)
      yield 'store'
    end
    store(machine)
    visible(machine)
  end

  # Removes the local record even when the VPS is unreachable.
  def remove(id)
    machine = find(id)
    begin
      revoked = machine['private_key'].nil? || Remote.revoke(machine)
    rescue OperationError
      revoked = false
    end
    @database.execute('DELETE FROM machines WHERE id=?', [id])
    { 'revoked' => revoked }
  end

  private

  def store(machine)
    data = SQLite3::Blob.new(Vault.encrypt(JSON.generate(machine), @directory))
    @database.execute('INSERT INTO machines (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
                      [machine['id'], data])
  end

  def presence(value)
    value.is_a?(String) && !value.empty? ? value : nil
  end

  def validate(input)
    raise OperationError, 'Cadastro inválido.' unless input.is_a?(Hash)

    name = input['name'].to_s.strip
    host = input['host'].to_s.strip
    user = input['user'].to_s.strip
    port = Integer(input['port'].to_s, exception: false)
    valid_host = host.match?(/\A[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\z/i)
    if host.match?(/\A[0-9a-f:.]+\z/i) && host.include?(':')
      begin
        valid_host = IPAddr.new(host).ipv6?
      rescue IPAddr::Error
        valid_host = false
      end
    end
    unless name.length.between?(1, 60) && name.match?(/\A[^[:cntrl:]]+\z/) &&
           valid_host && user.match?(/\A[a-z_][a-z0-9_.-]{0,31}\z/i) && port&.between?(1, 65_535)
      raise OperationError, 'Confira o nome, endereço, usuário SSH e porta.'
    end
    raise OperationError, 'Permissão inválida.' unless ACCESS.include?(input['access'])
    raise OperationError, 'A senha não pode conter quebras de linha.' if input['password'].to_s.match?(/[\r\n\0]/)

    { 'name' => name, 'host' => host, 'user' => user, 'port' => port, 'access' => input['access'] }
  end

  def legacy?
    @database.get_first_value("SELECT count(*) FROM sqlite_master WHERE type='table' AND name='profiles'").positive?
  end

  # Version 0.1 stored profiles in plain text.
  def migrate
    @database.transaction(:immediate) do
      if legacy?
        @database.execute('SELECT id, name, host, user, port, enabled FROM profiles').each do |id, name, host, user, port, enabled|
          next if @database.get_first_value('SELECT 1 FROM machines WHERE id=?', [id])

          store('id' => id, 'name' => name, 'host' => host, 'user' => user, 'port' => port,
                'access' => enabled == 1 ? 'read' : 'none')
        end
        @database.execute('DROP TABLE profiles')
      end
    end
  end
end
