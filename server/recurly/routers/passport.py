from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import csv_import, passport
from ..db import get_db
from ..deps import current_user, get_today, owned_subscription
from ..models import Subscription, User
from ..schemas import CsvIn, PassportImportIn

router = APIRouter(prefix="/api", tags=["passport"])


def _all(db: Session, user: User) -> list[Subscription]:
    return list(db.scalars(select(Subscription).where(Subscription.user_id == user.id).order_by(Subscription.name)))


@router.get("/passport/schema")
def schema() -> dict:
    return passport.json_schema()


@router.get("/passport/export.zip")
def export_zip(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    return Response(
        passport.export_zip(_all(db, user)),
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="recurly-passports.zip"'},
    )


@router.get("/passport/export")
def export_all(user: User = Depends(current_user), db: Session = Depends(get_db)) -> JSONResponse:
    return JSONResponse([passport.export_subscription(s) for s in _all(db, user)])


@router.get("/passport/{sub_id}")
def export_one(sub_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> JSONResponse:
    return JSONResponse(passport.export_subscription(owned_subscription(db, user, sub_id)))


@router.post("/passport/import")
def import_passports(
    body: PassportImportIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> dict:
    result = passport.import_many(db, user, body.passports, body.mode, today)
    db.commit()
    return result


@router.post("/import/csv")
def analyze_csv(body: CsvIn, user: User = Depends(current_user)) -> dict:
    try:
        return csv_import.analyze(body.csv)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
