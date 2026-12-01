#!/bin/sh
# Removing the package removes everyone's local manybots data. An upgrade (dpkg -i a newer deb) is not a removal and keeps it.
case "$1" in
  remove|purge)
    for h in /home/* /root; do rm -rf "$h/.manybots-app" "$h/.config/manybots"; done ;;
esac
exit 0
