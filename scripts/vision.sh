#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .work/vision/Modules
swiftc -O -framework Vision -framework CoreImage -target arm64-apple-macosx14.0 -module-cache-path .work/vision/Modules -o .work/vision/StageVision mac/Vision.swift
