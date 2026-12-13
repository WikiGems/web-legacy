{
  description = "WikiGems development tools and encrypted settings";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    sops-nix.url = "github:Mic92/sops-nix";
    sops-nix.inputs.nixpkgs.follows = "nixpkgs";
    sbf = {
      url = "tarball+https://static.crates.io/crates/cargo-build-sbf/cargo-build-sbf-4.6.0.crate";
      flake = false;
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      sops-nix,
      sbf,
      ...
    }:
    let
      eachSystem = nixpkgs.lib.genAttrs [
        "aarch64-darwin"
        "x86_64-linux"
        "aarch64-linux"
      ];
    in
    {
      packages = eachSystem (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          platform-tools = pkgs.callPackage ./nix/platform-tools.nix { };
          ci = pkgs.buildEnv {
            name = "wikigems-ci";
            paths = with pkgs; [
              bun
              nodejs_24
              git
              lefthook
              oxfmt
              oxlint
              typescript_7
              gitleaks
            ];
            pathsToLink = [ "/bin" ];
          };
          cargo-build-sbf =
            let
              tools = self.packages.${system};
              sdk = "${tools.platform-tools}/v${tools.platform-tools.version}/platform-tools";
            in
            pkgs.writeShellScriptBin "cargo-build-sbf" ''
              if [ "$1" = build-sbf ]; then shift; fi
              export SOLANA_PLATFORM_TOOLS_DIR="${tools.platform-tools}"
              export PATH="${sdk}/rust/bin:$PATH"
              unset RUSTC CARGO
              exec ${tools.sbf-cli}/bin/cargo-build-sbf --no-rustup-override --skip-tools-install "$@"
            '';
          sbf-cli = pkgs.rustPlatform.buildRustPackage {
            pname = "cargo-build-sbf";
            version = "4.6.0";
            src = sbf;
            cargoLock.lockFile = "${sbf}/Cargo.lock";
            nativeBuildInputs = [ pkgs.pkg-config ];
            buildInputs = [ pkgs.openssl ];
            # The upstream integration tests download the Solana toolchain.
            doCheck = false;
          };
        }
      );
      devShells = eachSystem (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          tools = self.packages.${system};
          simulationTools = with pkgs; [
            tools.ci
            rustc
            cargo
            rustfmt
            clippy
            pkg-config
            openssl
            tools.cargo-build-sbf
          ];
          chrome = pkgs.playwright-driver.components.chromium;
          executable =
            {
              aarch64-darwin = "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
              x86_64-linux = "chrome-linux64/chrome";
              aarch64-linux = "chrome-linux-arm64/chrome";
            }
            .${system};
        in
        {
          simulation = pkgs.mkShell { packages = simulationTools; };
          default = pkgs.mkShell {
            packages =
              simulationTools
              ++ (with pkgs; [
                wrangler
                turso-cli
                envchain
                age
                sops
                solana-cli
                anchor
              ]);
            WIKIGEMS_WRANGLER = "${pkgs.wrangler}/bin/wrangler";
            CHROME_PATH = "${chrome}/${executable}";
          };
        }
      );
      nixosModules.default.imports = [
        sops-nix.nixosModules.sops
        ./nix/secrets.nix
      ];
      darwinModules.default.imports = [
        sops-nix.darwinModules.sops
        ./nix/secrets.nix
      ];
    };
}
