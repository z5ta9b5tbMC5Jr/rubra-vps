# Rubra VPS: Encryption at rest.
#
# @author Bypass-dev
# @copyright 2026 Bypass-dev
# @license MIT

require 'openssl'

# Encrypts records at rest. Windows uses DPAPI, which ties the data to the current
# Windows account. Other systems use AES-256-GCM with a key file readable by its owner.
module Vault
  WINDOWS = Gem.win_platform?

  if WINDOWS
    require 'fiddle'

    CRYPT32 = Fiddle.dlopen('crypt32.dll')
    KERNEL32 = Fiddle.dlopen('kernel32.dll')
    POINTER = Fiddle::TYPE_VOIDP
    SIGNATURE = [POINTER, POINTER, POINTER, POINTER, POINTER, Fiddle::TYPE_INT, POINTER].freeze
    PROTECT = Fiddle::Function.new(CRYPT32['CryptProtectData'], SIGNATURE, Fiddle::TYPE_INT)
    UNPROTECT = Fiddle::Function.new(CRYPT32['CryptUnprotectData'], SIGNATURE, Fiddle::TYPE_INT)
    LOCAL_FREE = Fiddle::Function.new(KERNEL32['LocalFree'], [POINTER], POINTER)
    UI_FORBIDDEN = 1
    BLOB = 'L x4 J'.freeze # DATA_BLOB on 64-bit Windows
  end

  module_function

  def encrypt(text, directory)
    return dpapi(PROTECT, text) if WINDOWS

    cipher = OpenSSL::Cipher.new('aes-256-gcm').encrypt
    cipher.key = master_key(directory)
    iv = cipher.random_iv
    body = cipher.update(text) + cipher.final
    iv + cipher.auth_tag + body
  end

  def decrypt(data, directory)
    return dpapi(UNPROTECT, data).force_encoding(Encoding::UTF_8) if WINDOWS

    cipher = OpenSSL::Cipher.new('aes-256-gcm').decrypt
    cipher.key = master_key(directory)
    cipher.iv = data.byteslice(0, 12)
    cipher.auth_tag = data.byteslice(12, 16)
    (cipher.update(data.byteslice(28..)) + cipher.final).force_encoding(Encoding::UTF_8)
  end

  def dpapi(function, data)
    source = Fiddle::Pointer[data.b]
    input = Fiddle::Pointer[[data.bytesize, source.to_i].pack(BLOB)]
    output = Fiddle::Pointer[("\0" * 16).b]
    if function.call(input, nil, nil, nil, nil, UI_FORBIDDEN, output).zero?
      raise OperationError, 'O Windows não conseguiu abrir os dados protegidos. Eles só funcionam na conta que os criou.'
    end

    size, address = output[0, 16].unpack(BLOB)
    begin
      Fiddle::Pointer.new(address)[0, size]
    ensure
      LOCAL_FREE.call(address)
    end
  end

  def master_key(directory)
    path = File.join(directory, 'master.key')
    begin
      File.open(path, File::WRONLY | File::CREAT | File::EXCL, 0o600) { |file| file.write(OpenSSL::Random.random_bytes(32)) }
    rescue Errno::EEXIST
      # Created on an earlier run.
    end
    File.binread(path)
  end
end
