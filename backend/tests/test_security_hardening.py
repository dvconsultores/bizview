"""Regression tests for the 2026-12 security audit fixes (pentest findings)."""
from types import SimpleNamespace

import pytest

from app.api import reports
from app.auth import google, passwords
from app.config import Settings
from app.errors import ApiError
from app.mail import lists as mail_lists
from app.security import bodylimit, profile, throttle
from tests.conftest import client, client_from, make_user, reauth, signed_in, sql

# --- rate-limit keys ------------------------------------------------------------------------

def test_ipv6_addresses_share_their_64_bucket():
    a = throttle.bucket("2001:db8:1:2::1")
    b = throttle.bucket("2001:db8:1:2:ffff:ffff:ffff:ffff")
    assert a == b == "2001:db8:1:2::/64"
    assert throttle.bucket("2001:db8:1:3::1") != a
    assert throttle.bucket("203.0.113.7") == "203.0.113.7"
    assert throttle.bucket("::ffff:203.0.113.7") == "203.0.113.7"
    assert throttle.bucket(None) is None


def test_rotating_ipv6_addresses_are_throttled_together():
    for i in range(1, 25):
        client_from(f"2001:db8:9:9::{i:x}").post(
            "/api/auth/login", json={"email": "nobody@example.com", "password": "x" * 12})
    r = client_from("2001:db8:9:9::ffff").post(
        "/api/auth/login", json={"email": "nobody@example.com", "password": "x" * 12})
    assert r.status_code == 429


# --- passwords ------------------------------------------------------------------------------

def test_verify_password_without_a_hash_is_false_not_an_error():
    assert passwords.verify_password(None, "anything-at-all") is False
    assert passwords.verify_password("", "anything-at-all") is False


def test_passwordless_account_reauth_is_refused_not_a_500(user):
    c = signed_in(user.email)
    sql("UPDATE app_user SET password_hash = NULL WHERE id = :id", id=user.id)
    r = c.post("/api/auth/reauth", json={"password": "whatever-password"})
    assert r.status_code == 401


# --- account lockout does not reveal accounts -----------------------------------------------

def test_locked_account_answers_like_an_unknown_email(user):
    sql("UPDATE app_user SET locked_until = now() + interval '10 minutes' WHERE id = :id",
        id=user.id)
    unknown = client().post("/api/auth/login",
                            json={"email": "nobody@example.com", "password": "wrong-pass-123"})
    locked = client().post("/api/auth/login",
                           json={"email": user.email, "password": "wrong-pass-123"})
    assert locked.status_code == unknown.status_code == 401
    assert locked.json()["error"]["code"] == unknown.json()["error"]["code"]


def test_failure_counter_is_atomic(user, db):
    from app.models import AppUser
    from app.services import users

    row = db.get(AppUser, user.id)
    sql("UPDATE app_user SET failed_attempts = 3 WHERE id = :id", id=user.id)
    # The in-memory value is stale (0); the database increment must still win.
    users.register_failure(db, row, None)
    db.commit()
    assert sql("SELECT failed_attempts FROM app_user WHERE id = :id", id=user.id)[0][0] == 4


# --- admin step-up ---------------------------------------------------------------------------

def test_admin_password_reset_requires_recent_reauth(admin, user):
    c = signed_in(admin.email)
    body = {"temporary_password": "Temp-password-42"}
    r = c.post(f"/api/admin/users/{user.id}/password", json=body)
    assert r.status_code == 403 and r.json()["error"]["code"] == "reauth_required"
    assert reauth(c).post(f"/api/admin/users/{user.id}/password", json=body).status_code == 204


# --- request body ceilings ------------------------------------------------------------------

def test_anonymous_routes_refuse_oversized_bodies():
    big = "x" * (bodylimit.limit_for("/api/auth/login") + 1)
    r = client().post("/api/auth/login", content=big,
                      headers={"content-type": "application/json"})
    assert r.status_code == 413
    assert bodylimit.limit_for("/api/projects/import") is None


# --- security profile -----------------------------------------------------------------------

def _internet(**kw) -> Settings:
    return Settings(database_url_bi="postgresql://x@localhost/x", security_profile="internet",
                    site_address="bi.example.com", cookie_secure=True,
                    direct_bi_role="bizview_direct", **kw)


def test_internet_profile_refuses_test_hooks(monkeypatch):
    monkeypatch.setattr(profile, "test_hooks_enabled", lambda: True)
    with pytest.raises(profile.ProfileError, match="BIZVIEW_TEST_HOOKS"):
        profile.enforce_at_start(_internet())


def test_internet_profile_refuses_public_docs(monkeypatch):
    monkeypatch.setattr(profile, "test_hooks_enabled", lambda: False)
    with pytest.raises(profile.ProfileError, match="DOCS_ENABLED"):
        profile.enforce_at_start(_internet(docs_enabled=True))


# --- Google domain authority ----------------------------------------------------------------

@pytest.mark.parametrize("email,hd,ok", [
    ("alice@gmail.com", None, True),
    ("alice@company.com", "company.com", True),
    ("alice@company.com", None, False),            # personal Google account on a company address
    ("alice@company.com", "other.com", False),
])
def test_google_authority(email, hd, ok):
    assert google.authoritative(google.Identity(sub="1", email=email, hd=hd, name=None)) is ok


# --- public doors serve only what the author published --------------------------------------

def _ctx(**definition):
    base = {"views": [{"id": "rank", "type": "ranking", "dimension": "cliente"}],
            "filters": ["region"]}
    return SimpleNamespace(definition={**base, **definition})


def test_public_pairs_drop_undeclared_filters():
    pairs = reports.public_pairs(_ctx(), [("filter.region", "N"), ("filter.cliente", "A"),
                                          ("filter.secreto", "x"), ("period", "mtd")])
    assert pairs == [("filter.region", "N"), ("filter.cliente", "A"), ("period", "mtd")]


def test_public_pairs_without_cross_filter_keep_only_declared_filters():
    ctx = _ctx(interactions={"cross_filter": False})
    assert reports.public_pairs(ctx, [("filter.cliente", "A")]) == []


def test_public_pairs_enforce_data_table_switch():
    ctx = _ctx(interactions={"data_table": False})
    with pytest.raises(ApiError) as e:
        reports.public_pairs(ctx, [("table", "1"), ("view", "rank")])
    assert e.value.status == 404
    assert reports.public_pairs(ctx, [("full", "1"), ("period", "mtd")]) == [("period", "mtd")]


# --- mail lists ------------------------------------------------------------------------------

def test_other_users_personal_list_is_not_resolvable(admin, user, db):
    owner = signed_in(admin.email)
    created = owner.post("/api/mail/lists", json={"name": "Privada", "visibility": "personal"})
    assert created.status_code == 201, created.text
    list_id = created.json()["id"]
    assert mail_lists.visible_ids(db, admin.id, [list_id]) == {list_id}
    assert mail_lists.visible_ids(db, user.id, [list_id]) == set()


def test_shared_list_members_hidden_from_non_editors(admin):
    reader = make_user("reader@example.com")
    owner = reauth(signed_in(admin.email))
    created = owner.post("/api/mail/lists", json={"name": "Equipo", "visibility": "compartida"})
    assert created.status_code == 201, created.text
    list_id = created.json()["id"]
    put = owner.put(f"/api/mail/lists/{list_id}/members",
                    json={"members": [{"address": "secret.person@example.org"}]})
    assert put.status_code == 200, put.text
    seen = signed_in(reader.email).get(f"/api/mail/lists/{list_id}")
    assert seen.status_code == 200
    assert "secret.person@example.org" not in seen.text
