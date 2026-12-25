#!/bin/sh
# Part of `npm run build`. On main, bumps the extension's version from the prefixes of the commits since
# the last release, on a new release/extension-<version> branch that you merge. See ai-extension/CLAUDE.md.
# Run from the extension folder (npm does this).
set -eu

TAG=extension/current
RELEASE_MESSAGE='config: release the Chrome extension'

if [ "$(git branch --show-current 2>/dev/null || true)" != "main" ]; then
    echo "Version not changed: not on main."
    exit 0
fi
if [ -n "$(git status --porcelain -- .)" ]; then
    echo "Cannot release: the extension has uncommitted changes. Commit or remove them first." >&2
    exit 1
fi

REMOTE=$(git config branch.main.remote || echo github)
git fetch -q --force "$REMOTE" "refs/tags/$TAG:refs/tags/$TAG" 2>/dev/null || true

version_of() { node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version'; }

if BASE=$(git rev-parse -q --verify "refs/tags/$TAG"); then
    CURRENT=$(version_of < package.json)
    RELEASED=$(git show "$TAG:./package.json" | version_of)
    if [ "$CURRENT" != "$RELEASED" ] &&
        [ "$(printf '%s\n' "$CURRENT" "$RELEASED" | sort -V | tail -n 1)" = "$RELEASED" ]; then
        echo "WARNING: version not changed. To release again, merge release/extension-$RELEASED into main and pull it." >&2
        exit 0
    fi
else
    # No release yet: start at the last change of the version.
    BASE=$(git log -1 --format=%H -G'"version":' -- package.json)
fi

COMMITS=$(git log --no-merges --format=%H --invert-grep --grep="^$RELEASE_MESSAGE" "$BASE..HEAD" -- .)
if [ -z "$COMMITS" ]; then
    echo "Version not changed: no new commits for the extension."
    exit 0
fi

has_prefix() { git log --no-walk --format=%B $COMMITS | grep -qiE "^($1):"; }

CHANGE=patch
if has_prefix 'feat|feature'; then CHANGE=minor; fi
if has_prefix 'breaking'; then CHANGE=major; fi

# npm makes no commit or tag from a subfolder of the repository, so the script makes both.
VERSION=$(npm version "$CHANGE" --no-git-tag-version | tail -n 1)
VERSION=${VERSION#v}
BRANCH="release/extension-$VERSION"

git checkout -q -b "$BRANCH"
git add package.json
if [ -f package-lock.json ]; then git add package-lock.json; fi
git commit -q -m "$RELEASE_MESSAGE $VERSION"
git tag -f "$TAG" >/dev/null

if git push -q --atomic "$REMOTE" "$BRANCH" "+refs/tags/$TAG"; then
    echo "Version $VERSION: merge $BRANCH into main."
else
    echo "Version $VERSION is committed on $BRANCH, but the push failed. Push that branch and the tag $TAG." >&2
fi
