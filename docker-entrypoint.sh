#!/bin/sh
set -e

# Files in the data folder are readable by Stuiver only.
umask 077

# Docker creates a bind-mounted data folder as root. When started as root (the default),
# hand the folder to the unprivileged user and continue as that user.
if [ "$(id -u)" = "0" ]; then
	chown -R node:node "$DATA_DIR"
	exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
