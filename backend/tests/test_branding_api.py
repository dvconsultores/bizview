"""The branding API and the surfaces that read it (066).

Proves the brief's acceptance list: the upload reaches the public document and the bytes, the
refusals change nothing, the precedence is uploaded → `LOGO_URL` → built-in tile, non-super users
are refused, the cache address changes on replacement, the text mode is audited, and the PDF and
the mailer read the same logo.
"""
import base64
import io

import pytest
from PIL import Image

from app.config import get_settings
from app.services import branding
from tests.conftest import client, signed_in, sql


def png(width: int = 300, height: int = 300, colour=(30, 120, 90)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), colour).save(buffer, format="PNG")
    return buffer.getvalue()


SVG = (b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
       b'<rect width="10" height="10" fill="#123456"/></svg>')


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def upload(c, data: bytes, filename: str = "logo.png", *, slot: str = "light",
           raster: bytes | None = None):
    body = {"slot": slot, "filename": filename, "data": b64(data)}
    if raster is not None:
        body["raster"] = b64(raster)
    return c.post("/api/admin/branding/logo", json=body)


def set_logo_url(value: str | None):
    settings = get_settings()
    previous = settings.logo_url
    settings.logo_url = value
    return previous


def test_only_the_super_user_reaches_the_write_endpoints(admin, user):
    for c in (signed_in(admin.email), signed_in(user.email)):
        assert c.get("/api/admin/branding").status_code == 403
        assert upload(c, png()).status_code == 403
        assert c.delete("/api/admin/branding/logo?slot=light").status_code == 403
        assert c.put("/api/admin/branding/text-mode", json={"mode": "logo"}).status_code == 403
    anon = client()
    assert anon.get("/api/admin/branding").status_code == 401
    assert upload(anon, png()).status_code == 401
    assert sql("SELECT count(*) FROM branding_logo") == [(0,)]
    assert sql("SELECT count(*) FROM audit_event WHERE kind LIKE 'branding_%'") == [(0,)]


def test_the_public_document_defaults_to_the_builtin_tile():
    r = client().get("/api/branding")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["logo"]["source"] == "default"
    assert body["logo"]["light"] is None and body["logo"]["dark"] is None
    assert body["favicon"] is None
    assert body["text_mode"] == "organization"
    assert body["product_name"] == "Panel de prueba"
    assert body["organization_name"] == "Cliente Demo"


def test_upload_reaches_the_document_assets_pdf_and_mail(superuser, db):
    c = signed_in(superuser.email)
    r = upload(c, png())
    assert r.status_code == 201, r.text
    admin = r.json()
    assert admin["source"] == "upload"
    assert admin["light"]["kind"] == "raster"
    assert admin["light"]["bytes"] > 0
    assert admin["light"]["urls"]["256"].startswith("/api/branding/logo?")
    assert admin["dark"] is None

    public = client().get("/api/branding").json()
    assert public["logo"]["source"] == "upload"
    assert public["logo"]["light"]["urls"]["64"] != public["logo"]["light"]["urls"]["256"]
    assert set(public["favicon"]) == {"32", "180", "192"}
    assert public["favicon"]["32"]["type"] == "image/png"

    logo = client().get(public["logo"]["light"]["urls"]["256"])
    assert logo.status_code == 200
    assert logo.headers["content-type"] == "image/png"
    assert logo.content.startswith(b"\x89PNG\r\n\x1a\n")
    assert logo.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert logo.headers["etag"].startswith('"')

    for size in (32, 180, 192):
        icon = client().get(public["favicon"][str(size)]["url"])
        assert icon.status_code == 200
        assert icon.headers["content-type"] == "image/png"

    # 066: the PDF and the mailer read the same stored logo, not a URL.
    assert branding.pdf_logo(db) == sql(
        "SELECT bytes FROM branding_logo_asset WHERE slot = 'light' AND variant = '256'")[0][0]
    mail = branding.mail_logo(db, "https://panel.example")
    assert mail.startswith("https://panel.example/api/branding/logo?")
    assert "v=" in mail

    assert sql("SELECT actor_id, detail FROM audit_event WHERE kind = 'branding_logo_set'") == [
        (superuser.id, {"slot": "light", "kind": "raster", "content_type": "image/png",
                        "bytes": len(png()), "width": 300, "height": 300})]


def test_an_svg_is_sanitised_and_served_as_a_vector(superuser, db):
    c = signed_in(superuser.email)
    r = upload(c, SVG, "logo.svg", raster=png(512, 512))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["light"]["kind"] == "svg"
    assert body["light"]["urls"]["64"] == body["light"]["urls"]["256"]

    public = client().get("/api/branding").json()
    vector = client().get(public["logo"]["light"]["urls"]["256"])
    assert vector.headers["content-type"] == "image/svg+xml"
    assert b"<script" not in vector.content
    assert public["favicon"]["32"]["type"] == "image/svg+xml"
    assert public["favicon"]["180"]["type"] == "image/png"
    # The raster companion is what the PDF can embed, and what the mailer asks for.
    assert branding.pdf_logo(db).startswith(b"\x89PNG")
    mail = branding.mail_logo(db, "https://panel.example")
    assert "raster=1" in mail
    served = client().get(mail.removeprefix("https://panel.example"))
    assert served.headers["content-type"] == "image/png"


@pytest.mark.parametrize(
    "data,filename,reason",
    [
        (b"x" * (branding.MAX_BYTES + 1), "logo.png", "too_large"),
        (b"not an image", "logo.png", "not_image"),
        (png(64, 64), "small.png", "raster_too_small"),
        (b'<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', "logo.svg", "svg_refused"),
    ],
)
def test_every_refusal_is_422_and_stores_nothing(superuser, data, filename, reason):
    c = signed_in(superuser.email)
    r = upload(c, data, filename)
    assert r.status_code == 422, r.text
    error = r.json()["error"]
    assert error["code"] == "branding_invalid"
    assert error["message"] == "El logo no se puede usar: revisa el motivo de cada archivo."
    assert error["problems"][0]["reason"] == reason
    assert sql("SELECT count(*) FROM branding_logo") == [(0,)]
    assert sql("SELECT count(*) FROM audit_event WHERE kind LIKE 'branding_%'") == [(0,)]
    assert signed_in(superuser.email).get("/api/admin/branding").json()["light"] is None


def test_a_refusal_leaves_the_previous_logo_in_place(superuser):
    c = signed_in(superuser.email)
    assert upload(c, png()).status_code == 201
    before = client().get("/api/branding").json()
    assert upload(c, png(64, 64), "small.png").status_code == 422
    after = client().get("/api/branding").json()
    assert after == before


def test_the_dark_version_needs_the_light_one_and_is_removed_alone(superuser):
    c = signed_in(superuser.email)
    r = upload(c, png(), slot="dark")
    assert r.status_code == 422, r.text
    assert r.json()["error"]["problems"][0]["reason"] == "dark_requires_light"

    assert upload(c, png()).status_code == 201
    light = client().get("/api/branding").json()["logo"]["light"]["urls"]["256"]
    assert upload(c, png(256, 256, (240, 240, 240)), slot="dark").status_code == 201
    public = client().get("/api/branding").json()
    assert public["logo"]["dark"] is not None
    assert public["logo"]["dark"]["urls"]["256"] != light

    r = c.delete("/api/admin/branding/logo?slot=dark")
    assert r.status_code == 200, r.text
    assert r.json()["dark"] is None
    assert client().get("/api/branding").json()["logo"]["light"]["urls"]["256"] == light

    r = c.delete("/api/admin/branding/logo?slot=light")
    assert r.status_code == 200
    assert client().get("/api/branding").json()["logo"]["source"] == "default"
    assert sql("SELECT count(*) FROM branding_logo") == [(0,)]
    assert sql("SELECT kind FROM audit_event WHERE kind LIKE 'branding_%' ORDER BY id") == [
        ("branding_logo_set",), ("branding_logo_set",), ("branding_logo_removed",),
        ("branding_logo_removed",)]


def test_removing_a_logo_that_is_not_there_is_404(superuser):
    c = signed_in(superuser.email)
    r = c.delete("/api/admin/branding/logo?slot=light")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
    assert c.delete("/api/admin/branding/logo?slot=sideways").status_code == 422


def test_the_precedence_is_uploaded_then_server_then_tile(superuser):
    previous = set_logo_url("/branding/logo.svg")
    try:
        server = client().get("/api/branding").json()
        assert server["logo"]["source"] == "url"
        assert server["logo"]["server_url"] == "/branding/logo.svg"
        assert server["logo"]["light"]["urls"]["256"] == "/branding/logo.svg"
        assert server["favicon"] is None

        c = signed_in(superuser.email)
        assert upload(c, png()).status_code == 201
        assert client().get("/api/branding").json()["logo"]["source"] == "upload"
        admin = c.get("/api/admin/branding").json()
        assert admin["source"] == "upload"

        assert c.delete("/api/admin/branding/logo?slot=light").status_code == 200
        back = client().get("/api/branding").json()
        assert back["logo"]["source"] == "url"
        assert c.get("/api/admin/branding").json()["server_url"] == "/branding/logo.svg"
    finally:
        set_logo_url(previous)


def test_replacing_changes_the_address_and_an_old_one_is_not_stale(superuser):
    c = signed_in(superuser.email)
    assert upload(c, png(300, 300, (30, 120, 90))).status_code == 201
    first = client().get("/api/branding").json()["logo"]["light"]["urls"]["256"]
    assert upload(c, png(300, 300, (200, 30, 30))).status_code == 201
    second = client().get("/api/branding").json()["logo"]["light"]["urls"]["256"]
    assert first != second

    old = client().get(first)
    assert old.status_code == 200
    assert old.headers["cache-control"] == "public, no-cache"
    new = client().get(second)
    assert new.headers["cache-control"] == "public, max-age=31536000, immutable"
    # The old address is revalidated, so it answers with the current bytes — never a stale 304.
    assert old.content == new.content


def test_the_public_document_answers_304_to_its_etag():
    c = client()
    first = c.get("/api/branding")
    assert first.headers["cache-control"] == "public, max-age=60, must-revalidate"
    assert first.headers["etag"]
    again = c.get("/api/branding", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304
    assert again.content == b""


def test_a_wide_logo_keeps_the_product_favicon(superuser):
    c = signed_in(superuser.email)
    assert upload(c, png(512, 128)).status_code == 201
    public = client().get("/api/branding").json()
    assert public["favicon"] is None
    assert client().get("/api/branding/favicon?size=32").status_code == 404


def test_unknown_or_missing_logo_answers():
    assert client().get("/api/branding/logo?theme=light&size=256").status_code == 404
    assert client().get("/api/branding/logo?theme=sideways").status_code == 422
    assert client().get("/api/branding/logo?size=4096").status_code == 422
    assert client().get("/api/branding/favicon?size=64").status_code == 422


def test_the_text_mode_is_saved_and_audited(superuser):
    c = signed_in(superuser.email)
    r = c.put("/api/admin/branding/text-mode", json={"mode": "logo"})
    assert r.status_code == 200, r.text
    assert r.json()["text_mode"] == "logo"
    assert client().get("/api/branding").json()["text_mode"] == "logo"
    r = c.put("/api/admin/branding/text-mode", json={"mode": "product"})
    assert r.status_code == 200
    assert sql("SELECT detail FROM audit_event WHERE kind = 'appearance_updated' "
               "ORDER BY id") == [
        ({"logo_text_mode": {"from": "organization", "to": "logo"}},),
        ({"logo_text_mode": {"from": "logo", "to": "product"}},)]

    r = c.put("/api/admin/branding/text-mode", json={"mode": "rainbow"})
    assert r.status_code == 422
    assert r.json()["error"]["fields"] == {"mode": "invalid"}
    assert client().get("/api/branding").json()["text_mode"] == "product"


def test_the_write_needs_the_csrf_header(superuser):
    c = signed_in(superuser.email)
    r = c.post("/api/admin/branding/logo",
               json={"slot": "light", "filename": "logo.png", "data": b64(png())},
               headers={"X-Requested-With": "xmlhttprequest"})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "csrf_failed"
