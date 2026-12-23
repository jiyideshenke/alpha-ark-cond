#!/usr/bin/env bash
# Download the upstream AlphaArk v0.3.1 release assets into models/ and check their SHA-256 (the sums are the ones
# GitHub reports for https://github.com/Archettto/alpha-ark/releases/tag/v0.3.1).
#   scripts/get_models.sh          econ-v0.3.1 (+ .json, .pt): the official baseline econ-v0.3.1-cond was trained from and is compared with
#   scripts/get_models.sh --all    also the placement generator / scorer (placement-v0.2.0.genrs is already shipped in models/)
# An asset that is present with the right sum is left alone. RELEASE_REPO / RELEASE_TAG select another release.
# Uses curl, wget or python3, whichever is there.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
REPO=${RELEASE_REPO:-Archettto/alpha-ark}
TAG=${RELEASE_TAG:-v0.3.1}
DEST=$ROOT/models
mkdir -p "$DEST"
BASE=(
  "econ-v0.3.1                 bb2f8abaf42d01757da0d2415dad76da78fa77188a2cc0dfcc4f9372c853b82d"
  "econ-v0.3.1.json            b64b91aad4e715c2234b2abe6691124f7758ac757077980a92ee06dbd1fc7de6"
  "econ-v0.3.1.pt              e0e36cf0b4a4618f4a858a0c5d5a317a89e1a139ca1a3c9259620a0c951e2f45"
)
EXTRA=(
  "placement-v0.2.0.genrs      f97cef538b69e0e194a7924ef482cf2c3ec282c14700ec036704024c09bfa82a"
  "placement-v0.2.0.pt         b5784964118a66db122afc436fba0849502b654c4b9832cf8330fe92deebf162"
)
[ "${1:-}" = "--all" ] && BASE+=("${EXTRA[@]}")

fetch() {  # fetch <url> <file>: curl, wget or python3, a few retries each
  if command -v curl >/dev/null 2>&1; then
    # Windows' curl (schannel) gives up with CRYPT_E_NO_REVOCATION_CHECK when the revocation servers are unreachable
    no_revoke=""; curl --version | grep -qi schannel && no_revoke="--ssl-no-revoke"
    curl -fL --retry 5 --retry-delay 3 $no_revoke -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$2" -t 5 "$1"
  else
    python3 - "$1" "$2" <<'PY'
import sys, time, urllib.request
url, dest = sys.argv[1], sys.argv[2]
for attempt in range(1, 7):
    try:
        with urllib.request.urlopen(url, timeout=60) as response, open(dest, "wb") as out:
            while True:
                chunk = response.read(1 << 20)
                if not chunk:
                    break
                out.write(chunk)
        sys.exit(0)
    except Exception as error:  # noqa: BLE001 - report whatever went wrong and retry
        print(f"attempt {attempt}: {error}", file=sys.stderr, flush=True)
        time.sleep(3)
sys.exit(1)
PY
  fi
}

verified() {  # verified <asset> <sha256>: is the file there with that sum?
  [ -s "$DEST/$1" ] || return 1
  if command -v sha256sum >/dev/null 2>&1; then
    [ "$(sha256sum < "$DEST/$1" | cut -d ' ' -f 1)" = "$2" ]
  else
    [ "$(shasum -a 256 < "$DEST/$1" | cut -d ' ' -f 1)" = "$2" ]
  fi
}

for row in "${BASE[@]}"; do
  set -- $row
  if verified "$1" "$2"; then echo "have    models/$1"; continue; fi
  echo "download $1"
  rm -f "$DEST/$1.part"
  fetch "https://github.com/$REPO/releases/download/$TAG/$1" "$DEST/$1.part"
  mv "$DEST/$1.part" "$DEST/$1"
  verified "$1" "$2" && echo "ok      models/$1" || { echo "sha256 mismatch: models/$1" >&2; exit 1; }
done
