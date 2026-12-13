#!/bin/sh
set -eu
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export WIKIGEMS_PROGRAM_SO="$dir/wikigems_program.so"
export MPL_CORE_SO="$dir/mpl_core.so"
exec "$dir/wikigems-demo-server"
