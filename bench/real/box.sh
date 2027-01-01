#!/bin/bash
# box.sh WORK HOME BHERMES [PATH...]   Run under `unshare -m`. Hides everything a task should not see (the answers, other
# runs, library copies), makes the system read-only, and then waits. WORK appears as /work/project, HOME as /work/home,
# the bhermes program as /work/bin/bhermes, and each extra PATH read-only where it was.
set -e
mount --make-rprivate /
box=$(mktemp -d); mount -t tmpfs tmpfs "$box"
mkdir -p "$box"/{project,home,bin,keep}
touch "$box/bin/bhermes"
mount --bind "$1" "$box/project"; mount --bind "$2" "$box/home"; mount --bind "$3" "$box/bin/bhermes"
shift 3; i=0
for p in "$@"; do mkdir -p "$box/keep/$i"; mount --bind "$p" "$box/keep/$i"; mount -o remount,bind,ro "$box/keep/$i"; i=$((i + 1)); done
mkdir -p /work; mount --rbind "$box" /work
mount --bind /usr /usr; mount -o remount,bind,ro /usr
mount -t tmpfs tmpfs /root; mount -t tmpfs tmpfs /home; [ -d /mnt ] && mount -t tmpfs tmpfs /mnt
i=0; for p in "$@"; do mkdir -p "$p"; mount --bind "/work/keep/$i" "$p"; i=$((i + 1)); done
mount -t tmpfs tmpfs /tmp
echo ready
exec sleep infinity
