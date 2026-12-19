#!/usr/bin/env bash
set -euo pipefail
root=$(pwd)
export DSH_HOME=$(mktemp -d)
export CI=1
pid=''
cleanup() { if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf "$DSH_HOME"; }
trap cleanup EXIT
[[ $(node -v) == v24.22.3 ]]
[[ $(dsh --version) == 0.3.0-rc.4 ]]
dsh ci-smoke --from-default-profile web --dump-config >/dev/null
dsh plugin --profile ci-smoke add "link:$root"
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
cat > "$DSH_HOME/profiles/ci-smoke/cordis.patch.yml" <<YAML
- id: webserver
  config:
    host: 127.0.0.1
    port: $port
- id: dsh-superagent
  config:
    stateDir: $DSH_HOME/state/superagent
YAML
dsh --profile ci-smoke --dump-config > "$DSH_HOME/composed.yml"
grep -q 'dsh-superagent-worker' "$DSH_HOME/composed.yml"
grep -q 'dsh-superagent-router' "$DSH_HOME/composed.yml"
dsh --profile ci-smoke --no-open > "$DSH_HOME/boot.log" 2>&1 &
pid=$!
python3 - "$port" "$pid" <<'PY'
import json,os,sys,time,urllib.request
port,pid=map(int,sys.argv[1:]);url=f'http://127.0.0.1:{port}/orchestrator/health'
for _ in range(60):
    os.kill(pid,0)
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'x-orchestrator-request':'1'}),timeout=2) as r: data=json.load(r)
    except (OSError,ValueError): time.sleep(1);continue
    health=data['health']; runtime=health.get('runtime',{}).get('state')
    if any(v.get('state')=='error' for v in health.values()): raise SystemExit('Profile health error: '+str({k:v.get('state') for k,v in health.items()}))
    if runtime in ('ready','paused') or data.get('setup',{}).get('problem'):
        print('Composed profile booted; health:',{k:v.get('state') for k,v in health.items()});break
    time.sleep(1)
else: raise SystemExit('Profile startup timed out')
PY
