// Writable system and CA certificates (docs/writable-system-plan.md).
//
// Writable system: $HOME/emuly/system.env holds EMULY_WRITABLE_SYSTEM=1, and boot.sh then adds
// -writable-system. $HOME stays on a codespace stop; /tmp does not.
//
// CA certificates: Android 14+ reads CA certs from the APEX folder /apex/com.android.conscrypt/cacerts,
// not from /system. So a writable /system does not help here. Instead, after each boot the runner
// copies the system CAs plus ours into a tmpfs over /system/etc/security/cacerts, and bind-mounts
// that over the APEX folder in zygote and every app. This needs root only, no writable system and
// no extra reboot. The certs live in $HOME/emuly/ca-certs as <subject_hash_old>.0 files.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

export const CERT_MAX_BYTES = 16 * 1024;
export const CERTS_MAX = 8;
const DIR = join(homedir(), "emuly");
const SYSTEM_ENV = join(DIR, "system.env");
const CERT_DIR = join(DIR, "ca-certs");
const PHONE_DIR = "/data/local/tmp/emuly-ca";

const PEM = /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\r?\n?$/;

/** One PEM certificate, or an error message the agent can act on. */
export function checkPem(pem) {
  if (typeof pem !== "string" || !pem) return "pem is required: the CA certificate in PEM text.";
  if (Buffer.byteLength(pem) > CERT_MAX_BYTES) return `pem is larger than ${CERT_MAX_BYTES / 1024} KB.`;
  const text = pem.trim() + "\n";
  if (!PEM.test(text)) return "pem must be exactly one PEM certificate (-----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----).";
  return undefined;
}

/** Android's cert file name: the OpenSSL subject_hash_old, then ".0". */
export const certFileName = hash => {
  if (!/^[0-9a-f]{8}$/.test(hash)) throw new Error("bad subject hash");
  return `${hash}.0`;
};

/** The root script for the phone. It reads the certs from PHONE_DIR and ends with "emuly-ok". */
export function applyScript() {
  return `set -e
D=${PHONE_DIR}
S=/system/etc/security/cacerts
A=/apex/com.android.conscrypt/cacerts
rm -rf $D/all; mkdir -p -m 700 $D/all
# The system CAs first. On a second apply this reads our own tmpfs, which already holds them.
if [ -d $A ]; then cp $A/* $D/all/; else cp $S/* $D/all/; fi
cp $D/certs/*.0 $D/all/
grep -q " $S tmpfs " /proc/mounts || mount -t tmpfs tmpfs $S
rm -f $S/*; cp $D/all/* $S/
chown root:root $S/*; chmod 644 $S/*; chcon u:object_r:system_file:s0 $S/*
if [ -d $A ]; then
  Z="$(pidof zygote zygote64 || true)"
  for z in $Z; do nsenter --mount=/proc/$z/ns/mnt -- mount --bind $S $A || true; done
  # Apps that run now have their own mount namespace: give each one the same view.
  for p in $(ps -A -o PID=,PPID= | while read pid ppid; do for z in $Z; do [ "$ppid" = "$z" ] && echo $pid; done; done); do
    nsenter --mount=/proc/$p/ns/mnt -- mount --bind $S $A 2>/dev/null || true
  done
fi
rm -rf $D/all
echo emuly-ok
`;
}

export function createSystemWrite({ adb, run }) {
  async function certNames() {
    try { return (await readdir(CERT_DIR)).filter(name => /^[0-9a-f]{8}\.0$/.test(name)).sort(); }
    catch { return []; }
  }

  return {
    async writable() {
      try { return /^EMULY_WRITABLE_SYSTEM=1$/m.test(await readFile(SYSTEM_ENV, "utf8")); } catch { return false; }
    },
    async setWritable(on) {
      await mkdir(DIR, { recursive: true });
      if (on) await writeFile(SYSTEM_ENV, "EMULY_WRITABLE_SYSTEM=1\n");
      else await rm(SYSTEM_ENV, { force: true });
    },
    certNames,

    /** Save one CA cert on the codespace. Returns its Android file name. */
    async saveCert(pem) {
      const problem = checkPem(pem);
      if (problem) throw Object.assign(new Error(problem), { status: 400 });
      const text = pem.trim() + "\n";
      await mkdir(CERT_DIR, { recursive: true });
      // A unique name: two installs at the same time must not read each other's file.
      const tmp = join(CERT_DIR, `new-${randomUUID()}.pem`);
      await writeFile(tmp, text);
      try {
        // openssl also checks that this is a real certificate and that it is a CA.
        const info = String(await run("openssl", ["x509", "-in", tmp, "-noout", "-subject_hash_old", "-ext", "basicConstraints"], { timeout: 10_000 }));
        if (!/CA:TRUE/.test(info)) throw Object.assign(new Error("This certificate is not a CA (basicConstraints CA:TRUE is missing)."), { status: 400 });
        const name = certFileName(info.split("\n")[0].trim());
        const names = await certNames();
        if (!names.includes(name) && names.length >= CERTS_MAX) {
          throw Object.assign(new Error(`The phone already has ${CERTS_MAX} CA certificates. Remove one first.`), { status: 409 });
        }
        await writeFile(join(CERT_DIR, name), text);
        return name;
      } catch (error) {
        if (error.status) throw error;
        throw Object.assign(new Error("The certificate could not be read. Send one PEM CA certificate."), { status: 400 });
      } finally { await rm(tmp, { force: true }); }
    },
    async removeCert(name) {
      if (!/^[0-9a-f]{8}\.0$/.test(name ?? "")) throw Object.assign(new Error("name is a cert file name such as 9a5ba575.0."), { status: 400 });
      await rm(join(CERT_DIR, name), { force: true });
    },

    /**
     * Put the saved certs into the running Android. With no certs this does nothing: a phone that
     * never used this feature runs no root command. Removing the last cert takes effect on the next boot.
     */
    async apply() {
      const names = await certNames();
      if (!names.length) return { applied: 0 };
      await adb(["shell", `rm -rf ${PHONE_DIR}; mkdir -p ${PHONE_DIR}/certs`], { timeout: 15_000 });
      await adb(["push", ...names.map(name => join(CERT_DIR, name)), `${PHONE_DIR}/certs/`], { timeout: 30_000 });
      const scriptFile = join(DIR, "ca-apply.sh");
      await writeFile(scriptFile, applyScript());
      await adb(["push", scriptFile, `${PHONE_DIR}/apply.sh`], { timeout: 15_000 });
      // su 0 keeps adbd as it is. adb root would restart adbd and cut scrcpy and every adb session.
      const out = String(await adb(["shell", `su 0 sh ${PHONE_DIR}/apply.sh`], { timeout: 30_000 }).catch(error => error.stdout ?? ""));
      if (!out.includes("emuly-ok")) throw Object.assign(new Error("Android did not accept the CA certificates."), { status: 502 });
      return { applied: names.length };
    },
  };
}
