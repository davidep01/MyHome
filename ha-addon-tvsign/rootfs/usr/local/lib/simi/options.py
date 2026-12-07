"""Opzioni dell'add-on → variabili d'ambiente di tvsign (stampate come `export`).

Solo variabili documentate da tvsign 1.0.2. Un'opzione vuota non esporta nulla,
così il valore resta modificabile dall'interfaccia di tvsign (in tvsign una
variabile d'ambiente rende l'impostazione di sola lettura).
"""
import json
import os
import shlex
import sys
from pathlib import Path

PUID = int(os.environ.get("PUID", "1000"))
PGID = int(os.environ.get("PGID", "1000"))


def main(options_path: str, data_dir: str) -> None:
    try:
        options = json.loads(Path(options_path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print(f"echo {shlex.quote(f'simi-tvsign: opzioni illeggibili ({exc}), uso i valori di tvsign')} >&2")
        return
    env: dict[str, str] = {}

    password_file = Path(data_dir) / ".admin-password"
    password = str(options.get("admin_password") or "")
    if password:
        if len(password) < 8:
            print("echo 'simi-tvsign: admin_password troppo corta (minimo 8 caratteri): ignorata' >&2")
        else:
            # File 0600 dell'utente tvsign: la password non passa per l'ambiente del processo.
            password_file.write_text(password, encoding="utf-8")
            os.chmod(password_file, 0o600)
            os.chown(password_file, PUID, PGID)
            env["TVSIGN_PASSWORD_FILE"] = str(password_file)
    else:
        password_file.unlink(missing_ok=True)

    hours = options.get("renew_before_hours")
    if isinstance(hours, int) and 12 <= hours <= 150:
        env["TVSIGN_RENEW_BEFORE_HOURS"] = str(hours)
    for key, var in (("anisette_url", "TVSIGN_ANISETTE_URL"), ("ntfy_url", "TVSIGN_NTFY_URL")):
        value = str(options.get(key) or "").strip()
        if value:
            env[var] = value
    level = options.get("log_level")
    if level in ("debug", "info", "warning", "error"):
        env["TVSIGN_LOG_LEVEL"] = level

    for name, value in env.items():
        print(f"export {name}={shlex.quote(value)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
