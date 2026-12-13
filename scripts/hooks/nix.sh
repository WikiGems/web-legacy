# Lefthook sources this before resolving its executable, including in GUI clients.
if ! command -v nix >/dev/null 2>&1; then
  export PATH="/nix/var/nix/profiles/default/bin:/usr/local/bin:$PATH"
fi
tools=$(nix build --no-link --print-out-paths --no-update-lock-file .#ci) || exit 1
export PATH="$tools/bin:$PATH"
