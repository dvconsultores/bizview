"""The CLI bootstrap applies the configured analytics retention (feature 076)."""
from app import cli
from app.db import get_sessionmaker


def test_cli_bootstrap_purges_analytics_with_retention(superuser, monkeypatch):
    calls = []
    monkeypatch.setattr(cli.profile, "enforce_at_start", lambda *args: None)
    monkeypatch.setattr(cli.crypto, "verify_key_at_start", lambda *args: None)
    monkeypatch.setattr(cli.crypto, "get_keyring", lambda: None)
    monkeypatch.setattr(cli.sessions, "purge_expired", lambda db: None)
    monkeypatch.setattr(cli.audit, "purge_older_than", lambda db: None)
    monkeypatch.setattr(cli.throttle, "purge", lambda db: None)
    monkeypatch.setattr("app.voice.audit.purge", lambda db, days: None)
    monkeypatch.setattr("app.analytics.audit.purge",
                        lambda db, days: calls.append(days))
    monkeypatch.setattr("app.projects.fs.check_dir", lambda: True)
    monkeypatch.setattr("app.projects.service.purge_trash", lambda db: None)
    monkeypatch.setattr("app.sources.service.import_legacy_origin", lambda *args: None)
    monkeypatch.setattr("app.projects.importer.upgrade", lambda db: None)
    monkeypatch.setattr("app.services.themes.refresh_builtins", lambda *args: 0)
    with get_sessionmaker().begin() as db:
        from app.analytics import settings as analytics_settings
        analytics_settings.update(db, superuser.id, {"retention_days": 45})
        cli.bootstrap(db)
    assert calls == [45]
