# Rubra VPS: Stages the Ruby runtime bundled with the Windows installer.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'fileutils'
require 'rbconfig'
require 'tmpdir'
require 'sqlite3'

GEMS = %w[sqlite3 net-ssh ed25519 x25519 bcrypt_pbkdf].freeze

abort 'Use RubyInstaller x64 UCRT para gerar o instalador Windows.' unless Gem::Platform.local.to_s == 'x64-mingw-ucrt'

source = File.expand_path('..', File.dirname(RbConfig.ruby))
destination = File.expand_path('../.release/ruby-runtime', __dir__)
gem_directory = File.join(destination, 'lib', 'ruby', 'gems', RbConfig::CONFIG.fetch('ruby_version'))

# Stage into an empty directory so a runtime update cannot leave older DLLs or gems behind.
FileUtils.rm_rf(destination)
FileUtils.mkdir_p([File.join(destination, 'bin'), File.join(destination, 'lib')])
FileUtils.cp(RbConfig.ruby, File.join(destination, 'bin'))
FileUtils.cp(Dir.glob(File.join(source, 'bin', '*.dll')), File.join(destination, 'bin'))
%w[bin/ruby_builtin_dlls lib/ruby].each do |path|
  FileUtils.cp_r(File.join(source, path), File.join(destination, File.dirname(path))) if File.directory?(File.join(source, path))
end
FileUtils.cp(File.join(source, 'LICENSE.txt'), destination)
FileUtils.mkdir_p([File.join(gem_directory, 'gems'), File.join(gem_directory, 'specifications')])
GEMS.each do |name|
  spec = Gem.loaded_specs.fetch(name)
  FileUtils.cp_r(spec.full_gem_path, File.join(gem_directory, 'gems'))
  FileUtils.cp(spec.loaded_from, File.join(gem_directory, 'specifications'))
  next if spec.extensions.empty?

  # RubyGems ignores a compiled gem without its build record.
  extensions = File.join(gem_directory, 'extensions', *spec.extension_dir.split('/').last(3)[0, 2])
  FileUtils.mkdir_p(extensions)
  FileUtils.cp_r(spec.extension_dir, extensions)
end

runtime = File.join(destination, 'bin', 'ruby.exe')
env = { 'GEM_HOME' => gem_directory, 'GEM_PATH' => gem_directory, 'RUBYOPT' => nil, 'RUBYLIB' => nil }
backend = File.expand_path('backend.rb', __dir__)
listing = Dir.mktmpdir do |data|
  Bundler.with_unbundled_env { IO.popen([env, runtime, backend, 'list', data], 'r+') { |io| io.write('null'); io.close_write; io.read } }
end
abort 'O backend falhou no Ruby empacotado.' unless listing.strip == '{"value":[]}'
