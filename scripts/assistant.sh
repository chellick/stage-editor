#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
cache="$PWD/.work/llm"
mkdir -p "$cache/src"
id='7b923e60af99239b876f33c192b736623ab573cf'
sha='f9de435f3b356d0be32198a3db551c100dcf2f6a4c85afb9c0f69a986a422fc0'
model='Qwen3.5-4B-Q4_K_M.gguf'
model_sha='00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'
check_file() {
  [[ -f "$1" ]] && echo "$2  $1" | shasum -a 256 -c - >/dev/null
}
fetch_verified() {
  if check_file "$1" "$2"; then return; fi
  curl -fsSL --retry 4 --connect-timeout 25 --max-time 1800 "$3" -o "$1.part"
  check_file "$1.part" "$2" || { echo "Checksum failed: $1" >&2; return 1; }
  mv "$1.part" "$1"
}
fetch_verified "$cache/src.tar.gz" "$sha" "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/$id"
if [[ ! -f "$cache/src/CMakeLists.txt" || ! -f "$cache/src/.revision-$id" ]];then
 tar -xzf "$cache/src.tar.gz" --strip-components=1 -C "$cache/src"
 touch "$cache/src/.revision-$id"
fi
cmake -S mac/assistant -B .work/llm/build -DSTAGE_LLAMA_DIR="$PWD/.work/llm/src" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=14.0
cmake --build "$cache/build" --target StageAssistant -j 4
fetch_verified "$cache/$model" "$model_sha" 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf'
echo "Stage Assistant is ready."
