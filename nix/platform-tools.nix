{
  stdenvNoCC,
  fetchurl,
  autoPatchelfHook,
  stdenv,
  zlib,
  lib,
}:
let
  system = stdenv.hostPlatform.system;
  archive =
    {
      aarch64-darwin = "osx-aarch64";
      aarch64-linux = "linux-aarch64";
      x86_64-linux = "linux-x86_64";
    }
    .${system};
  hashes = {
    aarch64-darwin = "17a89dae89936f045789d484140fd19a7bd992d4522d4ab0e9adeae565e35d12";
    aarch64-linux = "9732174e2217ccfa489dfd644cf9bd86c46226be83354c03b832f1b421596870";
    x86_64-linux = "7b82eb420b5aebd1e5590db0ae25c523eca06724d4238ae02139690535636c37";
  };
in
stdenvNoCC.mkDerivation rec {
  pname = "solana-platform-tools";
  version = "1.58";
  src = fetchurl {
    url = "https://github.com/anza-xyz/platform-tools/releases/download/v${version}/platform-tools-${archive}.tar.bz2";
    sha256 = hashes.${system};
  };
  nativeBuildInputs = lib.optionals stdenv.hostPlatform.isLinux [ autoPatchelfHook ];
  buildInputs = lib.optionals stdenv.hostPlatform.isLinux [
    stdenv.cc.cc.lib
    zlib
  ];
  dontStrip = true;
  dontUnpack = true;
  installPhase = ''
    mkdir -p "$out/v${version}/platform-tools"
    # Linux LLDB requires Python 3.10 and terminal libraries outside the build SDK.
    tar -xjf "$src" -C "$out/v${version}/platform-tools" \
      ${lib.optionalString stdenv.hostPlatform.isLinux "--exclude='*/bin/lldb*' --exclude='*/lib/liblldb*' --exclude='*/dist-packages/lldb'"}
    # The release links to a debugger helper absent from the SDK.
    find "$out" -type l -name lldb-argdumper -xtype l -delete
  '';
}
