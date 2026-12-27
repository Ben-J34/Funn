#!/usr/bin/env bash
# Installe Blender comme module Python, hors du dépôt (environ 1,1 Go, une trentaine de secondes).
# Usage : bash installer.sh [dossier]     affiche le chemin du Python à utiliser
set -euo pipefail
ou="${1:-${FUNN_BLENDER:-$HOME/.cache/funn-blender}}"
if ! "$ou/bin/python" -c 'import bpy' >/dev/null 2>&1; then
  python3 -m venv "$ou"
  "$ou/bin/pip" install -q --disable-pip-version-check 'bpy==5.3.1' >&2
fi
echo "$ou/bin/python"
