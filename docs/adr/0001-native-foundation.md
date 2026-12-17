# 0001 Native development foundation

12 December 2026 · Development only

Follow ADR 01, 02, 04, 05 and 13. Native ARM64 Python 3.13.5 was available with compatible FastAPI, SQLAlchemy, cryptography Argon2id and Pillow packages. The proposed 3.12 interpreter was absent from PATH. Node 24.5.0 ran the Next.js 16.4.6 webpack build with one worker. Check the vision environment separately before selecting an inference runtime. No global installs or containers.

The package registries were unreachable. The isolated venv was populated from locally installed Python 3.13 distributions including a separate development venv, verifying installed files against RECORD hashes and copying only dependency files. The version lock reflects those packages. This does not establish upstream authenticity. npm resolution used locally cached registry tarball metadata and integrity values, omitting absent optional binaries for other platforms. Recheck lock portability on Linux. Rebuild from trusted registries and run dependency security review before any deployment. The declared licenses are in [dependencies](../reports/dependencies.md).

Use Pillow's pixelwise minimum of the three RGB channels followed by the 250–255 histogram sum. This computes the reference predicate without adding NumPy to the API environment. Keep measurements in the local inventory. Neither filenames nor repeated hashes establish session membership.

The development origin is restricted to localhost and 127.0.0.1 on port 3000. Next proxies to port 8000. HTTP cookies are development-only. Random 256-bit opaque session tokens are hashed at rest. The CSRF token is a separate domain-prefixed digest of the raw token, returned only to same-origin clients. No shared session signing key is needed. Idle expiry is 30 minutes and absolute expiry is eight hours. Five failed attempts per account or 30 total within five minutes throttle login. Two concurrent Argon2id computations limit memory use. Reassess limits, HTTPS and cookie flags for LAN deployment.

Only API and web run now. Add native watcher and worker when their durable queues exist. No background training, model download, replay, live source integration or retention jobs.
