#!/bin/sh
# Copy a tagged release of G4V1N into this site's g4v1n/ folder.
# Usage: ./update-g4v1n.sh v1.2     (run from this folder; G4V1N lives next to it)
set -e
TAG="${1:?usage: ./update-g4v1n.sh <tag>, e.g. v1.2}"
cd "$(dirname "$0")"
git -C ../G4V1N rev-parse --verify --quiet "refs/tags/$TAG" >/dev/null || { echo "No tag $TAG in ../G4V1N"; exit 1; }
git -C ../G4V1N archive "$TAG" game.js audio.js music.js highscore.js | tar -x -C g4v1n
echo "g4v1n/ now has G4V1N $TAG. Check it, then commit and push:"
echo "  git add g4v1n && git commit -m \"G4V1N $TAG\" && git push"
