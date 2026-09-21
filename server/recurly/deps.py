"""Shared request dependencies."""
from __future__ import annotations

from datetime import date

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models
from .config import Config
from .db import get_db
from .models import Subscription, User, utcnow
from .security import hash_token

COOKIE = "recurly_session"


def get_config(request: Request) -> Config:
    return request.app.state.config


def get_today() -> date:
    return date.today()


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    row = db.scalar(select(models.Session).where(models.Session.token_hash == hash_token(token)))
    if row is None or row.expires_at < utcnow():
        raise HTTPException(401, "Your session has ended. Sign in again.")
    user = db.get(User, row.user_id)
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    return user


def owned_subscription(db: Session, user: User, sub_id: int) -> Subscription:
    sub = db.get(Subscription, sub_id)
    if sub is None or sub.user_id != user.id:
        raise HTTPException(404, "Subscription not found.")
    return sub
