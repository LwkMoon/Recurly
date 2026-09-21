from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models
from ..config import Config
from ..db import get_db
from ..deps import COOKIE, current_user, get_config
from ..models import User, utcnow
from ..schemas import Credentials, Registration
from ..security import hash_password, hash_token, new_token, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _start_session(db: Session, user: User, response: Response, cfg: Config) -> None:
    token = new_token()
    db.add(
        models.Session(
            user_id=user.id,
            token_hash=hash_token(token),
            expires_at=utcnow() + timedelta(days=cfg.session_days),
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE,
        token,
        max_age=cfg.session_days * 86400,
        httponly=True,
        samesite="lax",
        secure=cfg.cookie_secure,
        path="/",
    )


def _user_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(User)) or 0


def _public(user: User) -> dict:
    return {"id": user.id, "email": user.email}


@router.get("/status")
def status(db: Session = Depends(get_db), cfg: Config = Depends(get_config)) -> dict:
    count = _user_count(db)
    return {"has_users": count > 0, "signups_open": cfg.allow_signups or count == 0}


@router.post("/register", status_code=201)
def register(
    body: Registration,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    cfg: Config = Depends(get_config),
) -> dict:
    ip = request.client.host if request.client else "unknown"
    if not request.app.state.register_limit.hit(ip):
        raise HTTPException(429, "Too many attempts. Wait a while and try again.")
    if not cfg.allow_signups and _user_count(db) > 0:
        raise HTTPException(403, "Sign-ups are closed on this instance.")
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "An account with that email already exists.")
    user = User(email=body.email, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    _start_session(db, user, response, cfg)
    return _public(user)


@router.post("/login")
def login(
    body: Credentials,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    cfg: Config = Depends(get_config),
) -> dict:
    ip = request.client.host if request.client else "unknown"
    key = f"{ip}:{body.email}"
    if not request.app.state.login_limit.hit(key):
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")
    user = db.scalar(select(User).where(User.email == body.email))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "That email and password do not match.")
    request.app.state.login_limit.reset(key)
    _start_session(db, user, response, cfg)
    return _public(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    token = request.cookies.get(COOKIE)
    if token:
        row = db.scalar(select(models.Session).where(models.Session.token_hash == hash_token(token)))
        if row:
            db.delete(row)
            db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)) -> dict:
    return _public(user)
