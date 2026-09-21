from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..currency import CURRENCIES, DEFAULT_RATES, ZERO_DECIMAL, merged_rates
from ..db import get_db
from ..deps import current_user
from ..models import User
from ..schemas import SettingsPatch

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _payload(user: User) -> dict:
    return {
        "email": user.email,
        "display_currency": user.display_currency,
        "checkpoint_days": user.checkpoint_days,
        "trial_days": user.trial_days,
        "stale_days": user.stale_days,
        "review_every_days": user.review_every_days,
        "rates": merged_rates(user.rates),
        "default_rates": DEFAULT_RATES,
        "currencies": [
            {"code": code, "name": name, "symbol": symbol.strip(), "decimals": 0 if code in ZERO_DECIMAL else 2}
            for code, (name, symbol) in CURRENCIES.items()
        ],
    }


@router.get("")
def get_settings(user: User = Depends(current_user)) -> dict:
    return _payload(user)


@router.patch("")
def patch_settings(body: SettingsPatch, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    rates = data.pop("rates", None)
    for key, value in data.items():
        setattr(user, key, value)
    if rates is not None:
        user.rates = {code: value for code, value in rates.items() if abs(DEFAULT_RATES.get(code, 0) - value) > 1e-9}
    db.commit()
    return _payload(user)
