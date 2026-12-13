#!/bin/bash
set -eu
cd "$(dirname "$0")"
if ! docker info >/dev/null 2>&1; then
 echo "افتحي Docker Desktop أولًا ثم أعيدي تشغيل الملف."
 exit 1
fi
image=nasjhub-local-workspace11
docker build -t "$image" .
docker run --rm -it -v nasjhub_workspace11:/app/private -p 127.0.0.1:8766:8766 -e NASJ_DB=/app/private/workspace11.sqlite -e NASJ_DEMO=0 -e NASJ_URL=http://127.0.0.1:8766 "$image" sh -ec 'python -u setup11.py && echo "افتحي http://127.0.0.1:8766 في المتصفح" && exec python -m uvicorn app:app --host 0.0.0.0 --port 8766 --no-proxy-headers --no-access-log'
