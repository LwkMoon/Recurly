"""Regenerate schema/passport.v1.schema.json from the Passport model.

    python -m scripts.export_schema
"""
import json
from pathlib import Path

from recurly.passport import json_schema

target = Path(__file__).resolve().parents[2] / "schema" / "passport.v1.schema.json"
target.write_text(json.dumps(json_schema(), indent=2) + "\n")
print(f"wrote {target}")
