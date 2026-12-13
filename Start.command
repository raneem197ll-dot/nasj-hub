#!/bin/bash
set -e
cd "$(dirname "$0")"
export NASJ_REVIEW_KEY="$(openssl rand -hex 32)"
docker compose up --build -d
for n in {1..40}; do
 if curl -sf http://127.0.0.1:8765/api/health >/dev/null; then open "http://127.0.0.1:8765/review?key=$NASJ_REVIEW_KEY";exit 0; fi
 sleep 1
done
docker compose logs --tail=25
