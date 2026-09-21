#!/usr/bin/env python3
"""Copy the Recurly database to a backup file.

Works on any OS, needs only Python, and is safe while the server is running
(it uses SQLite's own backup, not a file copy).

    python deploy/backup.py                    # finds the database, writes ./backups/recurly-<time>.db
    python deploy/backup.py /mnt/usb/recurly   # choose the folder
    python deploy/backup.py --data-dir server/data

The database is found in this order: --data-dir, RECURLY_DATA_DIR, ./data, ./server/data.
"""
import argparse
import os
import sqlite3
import sys
from datetime import datetime
from pathlib import Path


def find_database(explicit: str | None) -> Path:
    if explicit:
        folders = [Path(explicit)]
    else:
        env = os.environ.get("RECURLY_DATA_DIR")
        folders = ([Path(env)] if env else []) + [Path("data"), Path("server/data")]
    for folder in folders:
        db = folder.expanduser() / "recurly.db"
        if db.is_file():
            return db
    tried = ", ".join(str(f / "recurly.db") for f in folders)
    sys.exit(f"No database found. Looked for: {tried}. Use --data-dir.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Back up the Recurly database.")
    parser.add_argument("out_dir", nargs="?", default="backups", help="folder for the backup (default: ./backups)")
    parser.add_argument("--data-dir", help="folder that contains recurly.db")
    args = parser.parse_args()

    source = find_database(args.data_dir)
    out_dir = Path(args.out_dir).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"recurly-{datetime.now():%Y%m%d-%H%M%S}.db"

    src = sqlite3.connect(source)
    dst = sqlite3.connect(target)
    try:
        with dst:
            src.backup(dst)
    finally:
        dst.close()
        src.close()
    print(f"Backed up {source} to {target}")


if __name__ == "__main__":
    main()
