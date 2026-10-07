#!/usr/bin/env bash
# Release helper for tag-per-track-mcp.
#
#   scripts/release.sh prepare X.Y.Z     Bump, build, bundle and test. Nothing is published.
#   scripts/release.sh publish           Commit, publish (Smithery, npm, MCP registry), tag and push.
#   scripts/release.sh publish --dry-run Show what publish would do, without changing anything.
#
# `publish` skips every step that is already done, so it can be re-run after a failure.
# Two steps stay interactive: `npm publish` (2FA) and `mcp-publisher login github`.

set -euo pipefail
cd "$(dirname "$0")/.."

PKG=tag-per-track-mcp
BUNDLE=tag-per-track.mcpb
SMITHERY_NAME=lori-ferrand/tag-per-track
REGISTRY_NAME=$(jq -r .mcpName package.json)
VERSION_FILES="package.json package-lock.json manifest.json server.json"
MAX_BUNDLE_BYTES=$((25 * 1024 * 1024)) # Smithery limit
# Folder used for the offline dry-run of triage_demo_folder (override with DEMO_DIR=...)
DEMO_DIR=${DEMO_DIR:-"$(cd .. && pwd)/tracks demo"}
# Closed port: the checks must never reach the real API
OFFLINE_API=http://127.0.0.1:9/api

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32mok\033[0m %s\n' "$*"; }
skip() { printf '    \033[33mskip\033[0m %s\n' "$*"; }
die()  { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

need() {
  for bin in "$@"; do
    command -v "$bin" >/dev/null 2>&1 || die "'$bin' not found in PATH"
  done
}

# Fails unless the four version files agree; prints the version.
current_version() {
  local v
  v=$(jq -r .version package.json)
  [ "$(jq -r .version package-lock.json)" = "$v" ] || die "package-lock.json version differs from package.json ($v)"
  [ "$(jq -r .version manifest.json)" = "$v" ] || die "manifest.json version differs from package.json ($v)"
  [ "$(jq -r .version server.json)" = "$v" ] || die "server.json version differs from package.json ($v)"
  [ "$(jq -r '.packages[0].version' server.json)" = "$v" ] || die "server.json packages[0].version differs from package.json ($v)"
  echo "$v"
}

# Runs the server found in directory $1 with a clean, offline environment and
# sends it the JSON-RPC requests given as remaining arguments (after initialize).
probe() {
  local dir=$1
  shift
  {
    printf '%s\n' \
      '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"release-probe","version":"0"}}}' \
      '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
      "$@"
    sleep 6
  } | (cd "$dir" && env -i PATH="$PATH" HOME="$HOME" \
        API_URL="$OFFLINE_API/analyze" API_BASE_URL="$OFFLINE_API" \
        node build/index.js 2>/dev/null)
}

# Unzips the bundle and checks what it actually ships: version, tools and prompts
# identical to manifest.json, and an offline dry-run of triage_demo_folder.
test_bundle() {
  local version=$1 dir out
  dir=$(mktemp -d)
  unzip -q "$BUNDLE" -d "$dir"

  [ "$(jq -r .version "$dir/manifest.json")" = "$version" ] || die "bundle manifest.json is not $version"
  [ ! -e "$dir/node_modules/typescript" ] || die "bundle still contains node_modules/typescript"

  out=$(probe "$dir" \
    '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
    '{"jsonrpc":"2.0","id":3,"method":"prompts/list"}')

  [ "$(jq -r 'select(.id==1) | .result.serverInfo.version' <<<"$out")" = "$version" ] \
    || die "bundled server does not announce version $version"
  ok "server announces $PKG $version"

  # Smithery copies manifest.tools/prompts verbatim, so they must match the live listing.
  local live_tools manifest_tools live_prompts manifest_prompts
  live_tools=$(jq -S -c 'select(.id==2) | [.result.tools[] | {name, description, inputSchema}] | sort_by(.name)' <<<"$out")
  manifest_tools=$(jq -S -c '[.tools[] | {name, description, inputSchema}] | sort_by(.name)' manifest.json)
  [ "$live_tools" = "$manifest_tools" ] \
    || die "manifest.json tools differ from tools/list (names, descriptions or inputSchema) — update manifest.json"
  ok "$(jq 'length' <<<"$live_tools") tools match manifest.json: $(jq -r '[.[].name] | join(", ")' <<<"$live_tools")"

  live_prompts=$(jq -S -c 'select(.id==3) | [.result.prompts[] | {name, description, arguments}] | sort_by(.name)' <<<"$out")
  manifest_prompts=$(jq -S -c '[.prompts[] | {name, description, arguments}] | sort_by(.name)' manifest.json)
  [ "$live_prompts" = "$manifest_prompts" ] \
    || die "manifest.json prompts differ from prompts/list — update manifest.json"
  ok "$(jq 'length' <<<"$live_prompts") prompts match manifest.json: $(jq -r '[.[].name] | join(", ")' <<<"$live_prompts")"

  if [ -d "$DEMO_DIR" ]; then
    local call
    call=$(jq -c -n --arg dir "$DEMO_DIR" \
      '{jsonrpc:"2.0",id:4,method:"tools/call",params:{name:"triage_demo_folder",arguments:{folderPath:$dir,dryRun:true}}}')
    out=$(probe "$dir" "$call")
    [ "$(jq -r 'select(.id==4) | .result.isError // false' <<<"$out")" = "false" ] \
      || die "triage_demo_folder dry-run returned an error"
    ok "triage_demo_folder dry-run: $(jq -r 'select(.id==4) | .result.content[0].text | fromjson | "\(.totalFiles) files, \(.analyzed) analyzed"' <<<"$out")"
  else
    skip "triage_demo_folder dry-run (no folder at $DEMO_DIR, set DEMO_DIR to enable)"
  fi

  rm -rf "$dir"
}

cmd_prepare() {
  local version=${1:-}
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "usage: scripts/release.sh prepare X.Y.Z"
  need node npm jq zip unzip mcp-publisher

  step "Version $version"
  npm version "$version" --no-git-tag-version --allow-same-version >/dev/null
  sed -i '' 's/^  "version": ".*",$/  "version": "'"$version"'",/' manifest.json
  sed -i '' 's/^\( *\)"version": ".*",$/\1"version": "'"$version"'",/' server.json
  current_version >/dev/null
  ok "$VERSION_FILES"
  mcp-publisher validate >/dev/null || die "server.json is invalid (run: mcp-publisher validate)"
  ok "server.json is valid"

  step "Build"
  npm run build --silent
  ok "build/"

  step "Bundle $BUNDLE"
  local stage root=$PWD size
  stage=$(mktemp -d)/bundle
  mkdir -p "$stage"
  rm -f "$BUNDLE" # zip would otherwise append to the existing file
  cp -R build manifest.json package.json package-lock.json README.md LICENSE "$stage/"
  (
    cd "$stage"
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent
    find . -name '*.map' -delete
    # typescript is only an optional peer of viem/ox/abitype (24 MB, never loaded at runtime)
    rm -rf node_modules/typescript node_modules/.bin/tsc node_modules/.bin/tsserver
    zip -qr -X "$root/$BUNDLE" .
  )
  rm -rf "$(dirname "$stage")"
  size=$(stat -f %z "$BUNDLE")
  [ "$size" -le "$MAX_BUNDLE_BYTES" ] || die "bundle is $((size / 1024 / 1024)) MB, over the 25 MB Smithery limit"
  ok "$((size / 1024 / 1024)) MB (limit 25 MB)"

  step "Test the unzipped bundle (offline)"
  test_bundle "$version"

  step "Ready"
  echo "    $version is built, bundled and tested. Nothing has been published."
  echo "    Next: scripts/release.sh publish"
}

smithery_version() {
  local tmp
  tmp=$(mktemp)
  curl -fsSL "https://api.smithery.ai/servers/${SMITHERY_NAME/\//%2F}/download" -o "$tmp" 2>/dev/null \
    && unzip -p "$tmp" manifest.json 2>/dev/null | jq -r .version
  rm -f "$tmp"
}

npm_has_version() {
  [ "$(npm view "$PKG@$1" version --prefer-online 2>/dev/null)" = "$1" ]
}

registry_has_version() {
  curl -fsS "https://registry.modelcontextprotocol.io/v0/servers?search=$PKG" 2>/dev/null \
    | jq -e --arg n "$REGISTRY_NAME" --arg v "$1" \
        'any(.servers[] | (.server // .); .name == $n and .version == $v)' >/dev/null
}

cmd_publish() {
  local dry=0
  [ "${1:-}" = "--dry-run" ] && dry=1
  need node npm npx jq curl unzip git mcp-publisher

  local version tag branch
  version=$(current_version)
  tag="v$version"
  branch=$(git branch --show-current)

  # In dry-run mode, print the command instead of running it.
  run() { if [ $dry = 1 ]; then echo "    would run: $*"; else "$@"; fi; }

  step "Pre-flight for $version"
  [ "$branch" = "main" ] || die "on branch '$branch', releases are made from main"
  [ -f "$BUNDLE" ] || die "$BUNDLE not found — run: scripts/release.sh prepare $version"
  [ "$(unzip -p "$BUNDLE" manifest.json | jq -r .version)" = "$version" ] \
    || die "$BUNDLE is not version $version — run: scripts/release.sh prepare $version"
  [ "$(unzip -p "$BUNDLE" package.json | jq -r .mcpName)" = "$REGISTRY_NAME" ] \
    || die "$BUNDLE package.json has no matching mcpName"
  # Only the version files may be uncommitted: the release must match committed code.
  # shellcheck disable=SC2086
  if [ -n "$(git status --porcelain -- . $(printf ':!%s ' $VERSION_FILES))" ]; then
    git status --short
    die "uncommitted changes other than the version files — commit or stash them first"
  fi
  ok "branch main, bundle is $version, working tree clean"

  if [ $dry = 0 ]; then
    echo
    echo "    This publishes $PKG $version to Smithery, npm and the MCP registry,"
    echo "    then tags $tag and pushes to origin."
    read -r -p "    Type the version to confirm: " answer
    [ "$answer" = "$version" ] || die "aborted"
  fi

  step "Commit"
  # shellcheck disable=SC2086
  if [ -n "$(git status --porcelain -- $VERSION_FILES)" ]; then
    # shellcheck disable=SC2086
    run git add $VERSION_FILES
    run git commit -q -m "chore: release $tag"
    ok "chore: release $tag"
  else
    skip "version files already committed"
  fi

  step "Smithery"
  if [ "$(smithery_version)" = "$version" ]; then
    skip "Smithery already serves $version"
  else
    run npx -y @smithery/cli@latest mcp publish "./$BUNDLE" -n "$SMITHERY_NAME"
    if [ $dry = 0 ]; then
      [ "$(smithery_version)" = "$version" ] || die "Smithery does not serve $version after publish"
      ok "Smithery serves $version"
    fi
  fi

  step "npm"
  if npm_has_version "$version"; then
    skip "$PKG@$version already on npm"
  else
    run npm publish
    if [ $dry = 0 ]; then
      # The CDN can answer 404 for about a minute after a publish.
      local tries=0
      until npm_has_version "$version"; do
        tries=$((tries + 1))
        [ $tries -le 18 ] || die "$PKG@$version still not visible on npm after 3 minutes"
        sleep 10
      done
      ok "$PKG@$version is on npm"
    fi
  fi

  step "MCP registry"
  if registry_has_version "$version"; then
    skip "$REGISTRY_NAME $version already in the registry"
  else
    # The login token expires quickly: log in right before publishing.
    run mcp-publisher login github
    run mcp-publisher publish
    if [ $dry = 0 ]; then
      registry_has_version "$version" || die "$REGISTRY_NAME $version not found in the registry after publish"
      ok "$REGISTRY_NAME $version is in the registry"
    fi
  fi

  step "Tag and push"
  if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    skip "tag $tag already exists"
  else
    run git tag "$tag"
  fi
  run git push origin main
  run git push origin "$tag"

  step "Done"
  if [ $dry = 1 ]; then
    echo "    Dry run: nothing was changed."
  else
    echo "    $PKG $version is released."
  fi
}

case "${1:-}" in
  prepare) shift; cmd_prepare "$@" ;;
  publish) shift; cmd_publish "$@" ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
