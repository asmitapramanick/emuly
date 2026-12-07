# CA certificates and a writable system

> Read this file only if the task inspects HTTPS traffic, installs a CA certificate, or changes
> files in `/system`. If not, stop reading now.

## Trust a CA certificate (HTTPS inspection)

Use this for mitmproxy, Burp, Charles or a company CA. It needs no writable system and no restart.

```sh
node emuly.mjs cert <phone> install ~/.mitmproxy/mitmproxy-ca-cert.pem
```

Or `POST /v1/phones/<id>/system/cert` with `{"pem":"-----BEGIN CERTIFICATE-----..."}`.

- Send only the public CA certificate. Never send a private key.
- The reply names the file, for example `9a5ba575.0`. The cert comes back after each boot.
- Apps that were open keep their old trust store. Restart the app under test after the install.
- Apps that pin their certificates still refuse the CA. That is the app, not Emuly.
- Remove: `node emuly.mjs cert <phone> remove 9a5ba575.0` (takes effect on the next boot).
- Send the phone's traffic to the proxy with `references/tasks/proxy.md`.

## Writable system

Turn this on only when the user needs to change files in `/system`. Each change restarts Android.

```sh
node emuly.mjs system <phone> writable on
node emuly.mjs system <phone> writable off
```

Or `POST` / `DELETE /v1/phones/<id>/system/writable`. The reply is 202 with `restarting: true`.
Then wait: `GET /v1/phones/<id>?wait_for=ready&timeout_s=120`. Call it again while `timed_out` is true.

When the phone is ready, `/system` is already mounted read-write. Write as root, for example
`adb shell su 0 cp /data/local/tmp/my.xml /system/etc/`. The first time, the restart takes
longer: Emuly turns off verity and reboots Android once.

`adb root`, `adb remount` and `adb reboot` stay blocked. Use `adb shell su 0 ...` for root commands.

## When a phone read has `writable_system`

`GET /v1/phones` and `GET /v1/phones/<id>` show `writable_system: true` and `warnings` only while
it is on. This can be a phone that another agent changed earlier. Then:

1. Read `warnings` before you change system files, and tell the user once.
2. After each restart, check that your change is still there.
3. When the task is done, turn it off, unless the user wants to keep it.
