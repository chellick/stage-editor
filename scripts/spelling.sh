#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .work/spelling/Modules
swiftc -O -framework AppKit -target arm64-apple-macosx14.0 -module-cache-path .work/spelling/Modules -o .work/spelling/StageSpelling mac/Spelling.swift
