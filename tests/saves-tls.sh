#!/usr/bin/env bash
# Test-only: use a private new working directory to avoid touching existing keys.
set -eu
umask 077
mkdir tls
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout tls/test.key -out tls/test.crt
