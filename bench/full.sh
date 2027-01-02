#!/bin/bash
# The thorough comparison of bhermes and Hermes on a Mac. Everything goes into ~/bloody-hermes-test, and the same
# command goes on where it stopped.   curl -fsSL https://raw.githubusercontent.com/cddani85/bloody-hermes/COMMIT/bench/full.sh | bash -s COMMIT
main() {
  set -euo pipefail
  local ref=${1:?which commit}; shift; local base=${BASE:-$HOME/bloody-hermes-test} uv=0.11.32 arch sum; mkdir -p "$base"/{oss,tools}; cd "$base"
  git --version >/dev/null 2>&1 || { echo "Apple's developer tools are missing. Run: xcode-select --install   Then start this again."; exit 1; }
  if [ ! -d "src-$ref" ]; then
    echo "Fetching the tests"; rm -rf src.new; mkdir src.new
    curl -fsSL "https://codeload.github.com/cddani85/bloody-hermes/tar.gz/$ref" | tar xz -C src.new --strip-components 1; mv src.new "src-$ref"
  fi
  if [ ! -x py/bin/pytest ]; then
    echo "Fetching Python and pytest for the tests"
    case "$(uname -s)-$(uname -m)" in Darwin-arm64) arch=aarch64-apple-darwin sum=ed336d0ba49db8ef89b2b41fffa372ce63bd032f22a56f001c265891aec32829 ;; Darwin-x86_64) arch=x86_64-apple-darwin sum=77f5ca26c0de20e992a3677a174fe1121ee25c36f9b1434a863f75bf077a05eb ;; *) arch=x86_64-unknown-linux-gnu sum=aab924fd522efd06f1c5f3b93a243864fc453132c94b2dc49f1371b528a4b967 ;; esac
    [ -x tools/uv ] || { curl -fsSL "https://github.com/astral-sh/uv/releases/download/$uv/uv-$arch.tar.gz" -o tools/uv.tgz; echo "$sum  tools/uv.tgz" | shasum -a 256 -c - >/dev/null; tar xzf tools/uv.tgz -C tools --strip-components 1; }
    export UV_PYTHON_INSTALL_DIR="$base/python" UV_CACHE_DIR="$base/tools/cache"; rm -rf py
    tools/uv venv -q --managed-python --python 3.13 py && tools/uv pip install -q --python py/bin/python pytest==8.4.2 freezegun==1.5.5
  fi
  for r in python-humanize/humanize andialbrecht/sqlparse mahmoud/boltons; do
    [ -d "oss/${r#*/}" ] || { echo "Fetching ${r#*/}"; rm -rf oss/new; git clone -q "https://github.com/$r" oss/new; mv oss/new "oss/${r#*/}"; }
  done
  local awake=(); [ "$(uname -s)" != Darwin ] || awake=(caffeinate -ims)
  exec ${awake[@]+"${awake[@]}"} py/bin/python "src-$ref/bench/full.py" --base "$base" "$@" </dev/null
}
main "$@"
