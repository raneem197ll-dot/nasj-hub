#!/bin/bash
# نشر نَسْج من الماك. الاستخدام: افتحي Terminal واكتبي  bash  ثم مسافة، واسحبي هذا الملف إليه، واضغطي Enter.
cd "$(dirname "$0")/cf" || exit 1
if ! command -v node >/dev/null || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22 || (a===22 && b>=19)?0:1)'; then
  echo "تحتاجين Node. سأفتح صفحة التحميل: نزّلي LTS وثبّتيه ثم أعيدي الأمر."
  open "https://nodejs.org/en/download"; exit 1
fi
[ -d node_modules ] || npm ci --no-audit --no-fund || exit 1
node scripts/deploy.mjs "$@"
