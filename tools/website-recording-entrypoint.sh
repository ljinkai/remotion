#!/bin/sh
set -eu
# The application never receives NET_ADMIN. Configure confinement, then drop all
# capabilities and root before launching the HTTP worker and its browser.
proxy_ip="$(getent ahostsv4 recording-proxy | head -1 | awk '{print $1}')"
test -n "$proxy_ip"
iptables -P OUTPUT DROP
iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -d "$proxy_ip" -p tcp --dport 3128 -j ACCEPT
ip6tables -P OUTPUT DROP
ip6tables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
mkdir -p /run/website-recording /tmp/recording
printf 'container-v1\n' > /run/website-recording-isolation
chmod 0444 /run/website-recording-isolation
chown -R recorder:recorder /tmp/recording /run/website-recording
export WEBSITE_RECORDING_PROXY="http://$proxy_ip:3128"
export WEBSITE_RECORDING_ISOLATION=container-v1
exec setpriv --reuid=recorder --regid=recorder --init-groups --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs node tools/website-recording-runner.mjs
