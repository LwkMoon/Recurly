"""`python -m recurly` starts the server."""
import os

import uvicorn

from .config import VERSION, load_config, load_dotenv

if __name__ == "__main__":
    load_dotenv()
    _url = load_config().database_url
    if _url.startswith("sqlite:///"):
        print(f"Recurly {VERSION}. Database file: {_url.removeprefix('sqlite:///')}", flush=True)
    uvicorn.run(
        "recurly.main:create_app",
        factory=True,
        host=os.getenv("RECURLY_HOST", "127.0.0.1"),
        port=int(os.getenv("RECURLY_PORT", "8000")),
        reload=os.getenv("RECURLY_RELOAD", "").lower() in {"1", "true"},
    )
