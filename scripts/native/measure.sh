#!/usr/bin/env bash
# Memory, startup time and image size of one variant. Usage: measure.sh jvm|native out.csv   (run after stack.sh)
# 3 containers of each service are measured side by side after IDLE seconds (default 300); the medians are reported.
set -euo pipefail
V=$1; OUT=$2; IDLE=${IDLE:-300}
med() { sort -n | sed -n 2p; }
mem() { local p; p=$(docker inspect -f '{{.Id}}' "$1"); local d=/sys/fs/cgroup/system.slice/docker-$p.scope
  echo $(( ($(sudo cat $d/memory.current) - $(sudo awk '/^inactive_file /{print $2}' $d/memory.stat)) / 1048576 )); }
declare -A PORT=([ticket]=9090 [auth]=9091 [notification]=9092)
docker stop ticket auth notification >/dev/null
declare -A START
for s in ticket auth notification; do
  docker inspect $s -f '{{range .Config.Env}}{{println .}}{{end}}' | grep -vE '^(PATH|JAVA_HOME|JAVA_VERSION|LANG|LANGUAGE|LC_ALL|JAVA_TOOL_OPTIONS|$)' > /tmp/$s.env
  t=()
  for n in 1 2 3; do
    p=$(( ${PORT[$s]} + n * 100 )); a=$(date +%s%3N)
    docker run -d --name $s-$n --network sf --env-file /tmp/$s.env -p $p:${PORT[$s]} sisflow-$s-service:$V >/dev/null
    until curl -fs -m 2 localhost:$p/health >/dev/null 2>&1; do sleep 0.02; [ $(( $(date +%s%3N) - a )) -lt 180000 ] || { docker logs $s-$n | tail -40; exit 1; }; done
    t+=($(( $(date +%s%3N) - a )))
  done
  START[$s]=$(printf '%s\n' "${t[@]}" | med)
done
sleep "$IDLE"
echo "service,variant,idle_mb,after_load_mb,start_ms,image_mb" > $OUT
for s in ticket auth notification; do
  idle=$(for n in 1 2 3; do mem $s-$n; done | med)
  for n in 1 2 3; do seq 500 | xargs -P 8 -I{} curl -s -o /dev/null localhost:$(( ${PORT[$s]} + n * 100 ))/health & done; wait
  load=$(for n in 1 2 3; do mem $s-$n; done | med)
  echo "$s,$V,$idle,$load,${START[$s]},$(( $(docker image inspect -f '{{.Size}}' sisflow-$s-service:$V) / 1048576 ))" >> $OUT
done
cat $OUT
