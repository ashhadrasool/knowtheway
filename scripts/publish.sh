#!/usr/bin/env bash
# Publishes knowtheway to npm unless this version is already there, so a push to main that
# carries no version bump is a no-op instead of a failed `npm publish`.
set -euo pipefail

version=$(node -p "require('./packages/knowtheway/package.json').version")

if [ "${version}" = "0.0.0" ]; then
  echo "version is still 0.0.0, refusing to publish"
  exit 0
fi

if npm view "knowtheway@${version}" version >/dev/null 2>&1; then
  echo "knowtheway@${version} is already on npm, nothing to publish"
  exit 0
fi

npm run build -w knowtheway
npm publish -w knowtheway --provenance --access public --loglevel verbose
# changesets/action only pushes the tag and creates the GitHub release; the publish script must create the tag
git tag "knowtheway@${version}"
echo "New tag: knowtheway@${version}"
