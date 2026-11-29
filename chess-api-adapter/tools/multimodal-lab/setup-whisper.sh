#!/usr/bin/env bash
set -euo pipefail
usage() { printf '%s\n' 'Usage: bash tools/multimodal-lab/setup-whisper.sh [--help]'; }
if [[ $# -eq 1 && "$1" == '--help' ]]; then
  usage
  printf '%s\n' 'Install project-local whisper.cpp v1.8.7 (Metal) and the multilingual base model.' \
    'No global installs or camera/microphone access. Requires network, Python 3, Git, curl and Apple command-line tools.'
  exit 0
fi
if [[ $# -ne 0 ]]; then usage >&2; exit 2; fi
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
  printf '%s\n' 'This setup targets Apple Silicon macOS. Configure WHISPER_BIN/WHISPER_MODEL manually on other platforms.' >&2
  exit 1
fi
for tool in python3 git curl clang shasum; do command -v "$tool" >/dev/null; done
project="$(cd "$(dirname "$0")/../.." && pwd)"
root="$project/temp/multimodal-lab/toolchain"
venv="$root/venv"
source_dir="$root/whisper.cpp"
model="$root/ggml-base.bin"
revision=48f628a84833905ee4a0658ee6d4a5c915ce1997
model_hash=60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe
mkdir -p "$root"
if [[ ! -x "$venv/bin/cmake" ]]; then
  python3 -m venv "$venv"
  "$venv/bin/python" -m pip install --disable-pip-version-check 'cmake==3.31.6'
fi
if [[ ! -d "$source_dir" ]]; then
  git clone --depth 1 --branch v1.8.7 https://github.com/ggml-org/whisper.cpp.git "$source_dir"
fi
if [[ "$(git -C "$source_dir" rev-parse HEAD)" != "$revision" ]]; then
  printf '%s\n' 'Unexpected whisper.cpp revision; refusing to build.' >&2
  exit 1
fi
"$venv/bin/cmake" -S "$source_dir" -B "$source_dir/build" \
  -DCMAKE_BUILD_TYPE=Release -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON \
  -DWHISPER_BUILD_TESTS=OFF
"$venv/bin/cmake" --build "$source_dir/build" --config Release --target whisper-cli --parallel 2
if [[ ! -f "$model" ]]; then
  curl --fail --location --max-time 180 --output "$model.partial" \
    https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin
  "$venv/bin/python" - "$model.partial" "$model_hash" <<'PY'
import hashlib, pathlib, sys
path = pathlib.Path(sys.argv[1])
with path.open('rb') as stream:
    checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
if checksum != sys.argv[2] or path.stat().st_size != 147951465:
    raise SystemExit('Multilingual base model integrity check failed; partial file retained, not installed.')
PY
  mv -n "$model.partial" "$model"
fi
"$venv/bin/python" - "$model" "$model_hash" <<'PY'
import hashlib, pathlib, sys
path = pathlib.Path(sys.argv[1])
with path.open('rb') as stream:
    checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
if checksum != sys.argv[2] or path.stat().st_size != 147951465:
    raise SystemExit('Installed model integrity check failed.')
print('Verified multilingual base model SHA256:', checksum)
PY
printf 'WHISPER_BIN=%s\nWHISPER_MODEL=%s\n' "$source_dir/build/bin/whisper-cli" "$model"
