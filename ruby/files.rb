# Rubra VPS: File manager for the machine page.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'digest'
require 'shellwords'
require 'tempfile'

# Browses, edits and transfers files on a machine. Works as root when the machine allows it,
# so that configuration under /etc can be changed too.
class Files
  EDIT_LIMIT = 1_048_576
  ENTRY_LIMIT = 5_000
  TRANSFER_TIMEOUT = 600
  PATH = %r{\A/[^\0\n]*\z}.freeze
  NAME = %r{\A[^/\0\n]{1,255}\z}.freeze

  def initialize(machine)
    @machine = machine
  end

  def call(input)
    operation = input['operation']
    case operation
    when 'list' then list(input['path'])
    when 'read' then read(path(input['path']))
    when 'write' then write(path(input['path']), input['content'])
    when 'create' then create(path(input['path']), name(input['name']), input['folder'] == true)
    when 'rename' then rename(path(input['path']), name(input['name']))
    when 'delete' then delete(path(input['path']))
    when 'download' then download(path(input['path']), input['target'])
    when 'upload' then upload(input['sources'], path(input['path']))
    else raise OperationError, 'Operação desconhecida.'
    end
  end

  # Writes a text file for an assistant and returns what is needed to undo it: the previous content,
  # or nil when the file did not exist, and the fingerprint of what was written.
  def edit(target, content)
    target = path(target)
    raise OperationError, 'Conteúdo inválido.' unless content.is_a?(String) && content.bytesize <= EDIT_LIMIT

    session do |run|
      before = current(run, target)
      staged = stage(run, StringIO.new(content.b))
      finish(run, staged, "#{fresh(target)} cat -- \"$t\" > #{Shellwords.escape(target)} && #{adopt(target)}")
      { 'path' => target, 'before' => before, 'after' => Digest::SHA256.hexdigest(content.b) }
    end
  end

  # Puts back what `edit` replaced, unless the file changed again since then.
  def restore(backup)
    target = path(backup['path'])
    session do |run|
      now = current(run, target)
      unless now && Digest::SHA256.hexdigest(now.b) == backup['after']
        raise OperationError, 'O arquivo mudou depois da alteração da IA. Confira-o na aba Arquivos antes de desfazer.'
      end

      if backup['before'].nil?
        result = run.call("rm -f -- #{Shellwords.escape(target)}")
        raise OperationError, 'Não foi possível gravar na VPS.' unless result['exit_code'] == 0
      else
        staged = stage(run, StringIO.new(backup['before'].b))
        finish(run, staged, "cat -- \"$t\" > #{Shellwords.escape(target)}")
      end
      { 'restored' => true }
    end
  end

  private

  # The text of a file, or nil when it does not exist. The copy for undoing has to be whole text.
  def current(run, target)
    quoted = Shellwords.escape(target)
    result = run.call("if [ -e #{quoted} ]; then [ -f #{quoted} ] || exit 4; head -c #{EDIT_LIMIT + 1} -- #{quoted} || exit 1; else exit 3; fi", output: true)
    return nil if result['exit_code'] == 3
    raise OperationError, 'O caminho não é um arquivo comum.' if result['exit_code'] == 4
    raise OperationError, 'Arquivo não encontrado ou sem permissão.' unless result['exit_code'] == 0

    content = result['stdout'].force_encoding(Encoding::UTF_8)
    if content.bytesize > EDIT_LIMIT || content.include?("\0") || !content.valid_encoding?
      raise OperationError, 'O Rubra só guarda cópia de arquivos de texto de até 1 MB. Use executar_comando para este arquivo.'
    end

    content
  end

  def list(requested)
    session do |run|
      start = requested.to_s.empty? ? run.call('cd && pwd -P', root: false)['stdout'].strip : path(requested)
      quoted = Shellwords.escape(start)
      result = run.call("cd -- #{quoted} || exit 3; pwd -P; find . -mindepth 1 -maxdepth 1 " \
                        "-printf '%y\\t%Y\\t%s\\t%T@\\t%M\\t%u\\t%P\\0' 2>/dev/null | head -z -n #{ENTRY_LIMIT + 1}; exit 0",
                        output: true)
      raise OperationError, 'Pasta não encontrada ou sem permissão.' unless result['exit_code'] == 0

      location, listing = result['stdout'].split("\n", 2)
      entries = listing.to_s.split("\0").filter_map { |line| entry(line) }
      { path: location, limited: run.limited, truncated: entries.length > ENTRY_LIMIT,
        entries: entries.first(ENTRY_LIMIT).sort_by { |item| [item[:folder] ? 0 : 1, item[:name].downcase] } }
    end
  end

  def entry(line)
    type, target, size, time, mode, owner, name = text(line).split("\t", 7)
    return unless name && !name.empty?

    { name: name, folder: type == 'd' || (type == 'l' && target == 'd'), link: type == 'l', size: size.to_i,
      modified: time.to_f.to_i, mode: mode, owner: owner }
  end

  def read(target)
    session do |run|
      quoted = Shellwords.escape(target)
      result = run.call("[ -f #{quoted} ] || exit 3; head -c #{EDIT_LIMIT + 1} -- #{quoted}", output: true)
      raise OperationError, 'Arquivo não encontrado ou sem permissão.' unless result['exit_code'] == 0

      content = result['stdout']
      raise OperationError, 'O arquivo passa de 1 MB. Baixe-o para abrir no computador.' if content.bytesize > EDIT_LIMIT

      content.force_encoding(Encoding::UTF_8)
      raise OperationError, 'Este arquivo não é texto. Baixe-o para abrir no computador.' if content.include?("\0") || !content.valid_encoding?

      { content: content }
    end
  end

  # The text goes to a temporary file first, so an interrupted transfer never leaves the file half written.
  # Copying it over the original keeps the owner and the permissions.
  def write(target, content)
    raise OperationError, 'Conteúdo inválido.' unless content.is_a?(String) && content.bytesize <= EDIT_LIMIT

    session do |run|
      staged = stage(run, StringIO.new(content.b))
      finish(run, staged, "#{fresh(target)} cat -- \"$t\" > #{Shellwords.escape(target)} && #{adopt(target)}")
      { saved: true }
    end
  end

  def create(folder, name, directory)
    target = File.join(folder, name)
    quoted = Shellwords.escape(target)
    session do |run|
      result = run.call("[ -e #{quoted} ] && exit 4; #{directory ? 'mkdir --' : ': >'} #{quoted} || exit 1; #{adopt(target)}")
      raise OperationError, 'Já existe um item com esse nome.' if result['exit_code'] == 4
      raise OperationError, 'Não foi possível criar o item.' unless result['exit_code'] == 0

      { path: target }
    end
  end

  def rename(source, name)
    target = File.join(File.dirname(source), name)
    session do |run|
      result = run.call("[ -e #{Shellwords.escape(target)} ] && exit 4; mv -- #{Shellwords.escape(source)} #{Shellwords.escape(target)}")
      raise OperationError, 'Já existe um item com esse nome.' if result['exit_code'] == 4
      raise OperationError, 'Não foi possível renomear.' unless result['exit_code'] == 0

      { path: target }
    end
  end

  def delete(target)
    # The top folders hold the system itself.
    raise OperationError, 'Por segurança, o Rubra não apaga pastas da raiz do sistema.' if target.count('/') < 2 || target.end_with?('/')

    session do |run|
      result = run.call("[ -e #{Shellwords.escape(target)} ] || [ -L #{Shellwords.escape(target)} ] || exit 3; " \
                        "rm -rf -- #{Shellwords.escape(target)}")
      raise OperationError, 'Não foi possível apagar.' unless result['exit_code'] == 0

      { deleted: true }
    end
  end

  # Folders arrive as a .tar.gz archive. `target` is the local file the user chose.
  def download(source, target)
    raise OperationError, 'Destino inválido.' unless target.is_a?(String) && File.absolute_path?(target)

    quoted = Shellwords.escape(source)
    command = "if [ -d #{quoted} ]; then tar -czf - -C #{Shellwords.escape(File.dirname(source))} -- " \
              "#{Shellwords.escape(File.basename(source))}; elif [ -f #{quoted} ]; then cat -- #{quoted}; else exit 3; fi"
    partial = "#{target}.rubra-parcial"
    session do |run|
      result = File.open(partial, 'wb') { |file| run.call(command, output: file, timeout: TRANSFER_TIMEOUT) }
      unless result['exit_code'] == 0
        File.delete(partial)
        raise OperationError, 'O download demorou demais.' if result['timed_out']

        raise OperationError, 'Não foi possível baixar.'
      end
      File.rename(partial, target)
      { bytes: File.size(target) }
    end
  ensure
    File.delete(partial) if partial && File.exist?(partial)
  end

  # Sends files and folders from the computer into a folder of the VPS, keeping their names.
  def upload(sources, folder)
    unless sources.is_a?(Array) && !sources.empty? && sources.all? { |source| source.is_a?(String) && File.absolute_path?(source) && File.exist?(source) }
      raise OperationError, 'Caminho local não encontrado.'
    end

    session do |run|
      sources.each do |source|
        name = File.basename(source)
        target = File.join(folder, name)
        quoted = Shellwords.escape(target)
        if File.directory?(source)
          Tempfile.create('rubra-upload') do |archive|
            archive.close
            packed = system(Remote.tar, '-czf', archive.path, '-C', source, '.', in: File::NULL, out: File::NULL, err: File::NULL)
            raise OperationError, 'Não foi possível compactar a pasta local.' unless packed

            staged = File.open(archive.path, 'rb') { |file| stage(run, file) }
            finish(run, staged, "#{fresh(target)} mkdir -p -- #{quoted} && tar --no-same-owner -xzf \"$t\" -C #{quoted} && #{adopt(target, recursive: true)}")
          end
        else
          staged = File.open(source, 'rb') { |file| stage(run, file) }
          finish(run, staged, "#{fresh(target)} cat -- \"$t\" > #{quoted} && #{adopt(target)}")
        end
      end
      { sent: sources.length }
    end
  end

  # Writes to a private temporary file as the user and returns its path.
  def stage(run, input)
    result = run.call('umask 077; t=$(mktemp /tmp/rubra.XXXXXX) || exit 1; cat > "$t" || { rm -f "$t"; exit 1; }; echo "$t"',
                      root: false, input: input, timeout: TRANSFER_TIMEOUT)
    staged = result['stdout'].strip
    raise OperationError, 'Não foi possível enviar para a VPS.' unless result['exit_code'] == 0 && staged.start_with?('/')

    staged
  end

  def finish(run, staged, command)
    result = run.call("t=#{Shellwords.escape(staged)}; #{command}; code=$?; rm -f -- \"$t\"; exit $code", timeout: TRANSFER_TIMEOUT)
    raise OperationError, 'Não foi possível gravar na VPS.' unless result['exit_code'] == 0
  end

  # Remembers whether the item is new; only then does it take the owner of its folder.
  def fresh(target)
    "if [ -e #{Shellwords.escape(target)} ]; then new=; else new=1; fi;"
  end

  # Something created as root inside a user's folder would otherwise belong to root.
  def adopt(target, recursive: false)
    parent = Shellwords.escape(File.dirname(target))
    "{ [ -z \"${new-1}\" ] || chown #{recursive ? '-R ' : ''}--reference=#{parent} -- #{Shellwords.escape(target)} 2>/dev/null; true; }"
  end

  # Yields a function that runs a script, as root unless told otherwise, in one SSH session.
  def session
    Remote.with_key(@machine) do |ssh|
      limited = nil
      elevation = nil
      runner = lambda do |script, root: true, input: nil, output: nil, timeout: 30|
        if root
          # Checked once per session: each check is a round trip.
          elevation ||= [Remote.elevation(ssh, @machine)].flatten(1)
          prefix, password = elevation
          limited = prefix.nil?
          # The password and the file would share stdin, so files are always staged without root.
          raise OperationError, 'Entrada inválida.' if input && password
          command = "#{prefix}#{Remote.shell("exec </dev/null\n#{script}")}"
        else
          command, password = Remote.shell(script), nil
        end
        stream = output == true ? StringIO.new(''.b) : output
        result = Remote.run(ssh, command, timeout: timeout, input: input || password, output: stream)
        result['stdout'] = stream.string if output == true
        result
      end
      runner.define_singleton_method(:limited) { limited }
      yield runner
    end
  end

  def path(value)
    raise OperationError, 'Caminho inválido.' unless value.is_a?(String) && value.match?(PATH)

    value.length > 1 ? value.chomp('/') : value
  end

  def name(value)
    raise OperationError, 'Nome inválido.' unless value.is_a?(String) && value.match?(NAME) && !%w[. ..].include?(value)

    value
  end

  def text(value)
    value.dup.force_encoding(Encoding::UTF_8).scrub('?')
  end
end
