"""The installation logo's image rules (066) — no database.

The validation matrix the brief lists as rejection cases, and the renditions a stored logo gets:
a raster is re-encoded at 64/256 with no metadata left, a vector is sanitised with 044's rules, and
only a logo that is not wider than 2:1 produces favicons.
"""
import io

import pytest
from PIL import Image, PngImagePlugin

from app.services import branding


def png(width: int, height: int, *, colour=(30, 120, 90), comment: str | None = None) -> bytes:
    info = PngImagePlugin.PngInfo()
    if comment:
        info.add_text("Comment", comment)
    buffer = io.BytesIO()
    Image.new("RGBA", (width, height), (*colour, 255)).save(buffer, format="PNG", pnginfo=info)
    return buffer.getvalue()


SVG = (b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
       b'<rect width="10" height="10" fill="#123456"/></svg>')


def reasons(refused: branding.UploadRefused) -> list[str]:
    return [problem.reason for problem in refused.problems]


def test_a_raster_is_reencoded_at_both_sizes_without_its_metadata():
    source = png(300, 300, comment="camera serial 123")
    prepared = branding.prepare(source, filename="logo.png")

    assert prepared.kind == "raster"
    assert prepared.content_type == branding.PNG
    assert prepared.uploaded_bytes == len(source)
    assert set(branding.RASTER_SIZES) <= set(prepared.assets)
    for name, long_side in branding.RASTER_SIZES.items():
        content_type, width, height, data = prepared.assets[name]
        assert content_type == branding.PNG
        assert max(width, height) == long_side
        with Image.open(io.BytesIO(data)) as stored:
            assert stored.size == (width, height)
            assert "Comment" not in (stored.info or {})
    # A square logo also gets the three browser icons.
    for size in (32, 180, 192):
        content_type, width, height, data = prepared.assets[f"favicon{size}"]
        assert (content_type, width, height) == (branding.PNG, size, size)
        assert data.startswith(b"\x89PNG\r\n\x1a\n")


def test_a_wide_logo_keeps_no_favicon():
    prepared = branding.prepare(png(512, 128), filename="wordmark.png")
    assert (prepared.width, prepared.height) == (512, 128)
    assert not {name for name in prepared.assets if name.startswith("favicon")}


def test_a_tall_logo_also_skips_the_favicon():
    prepared = branding.prepare(png(128, 512), filename="logo.png")
    assert not {name for name in prepared.assets if name.startswith("favicon")}


def test_an_svg_is_sanitised_and_its_vector_is_the_icon():
    prepared = branding.prepare(SVG, filename="logo.svg")
    assert prepared.kind == "svg"
    assert prepared.content_type == branding.SVG
    content_type, _, _, data = prepared.assets["svg"]
    assert content_type == branding.SVG
    assert data.startswith(b"<svg")
    assert prepared.assets["favicon32"][0] == branding.SVG


def test_an_svg_with_a_browser_raster_gets_the_pdf_and_favicon_sizes():
    prepared = branding.prepare(SVG, filename="logo.svg", raster=png(512, 512))
    assert prepared.assets["svg"][0] == branding.SVG
    assert prepared.assets["256"][0] == branding.PNG
    # The 32 px icon stays the crisp vector; the larger icons are the companion's.
    assert prepared.assets["favicon32"][0] == branding.SVG
    assert prepared.assets["favicon180"][0] == branding.PNG
    assert prepared.width == prepared.height == 512


@pytest.mark.parametrize(
    "kwargs",
    [
        # 512 KB + 1 byte, refused before the type is even looked at.
        {"data": b"x" * (branding.MAX_BYTES + 1), "filename": "logo.png"},
        # A text file that pretends to be a PNG.
        {"data": b"this is not an image", "filename": "logo.png"},
        # A raster below the minimum on either side.
        {"data": png(64, 64), "filename": "small.png"},
        {"data": png(512, 64), "filename": "thin.png"},
        # The three SVG refusals of 044: a script, an external reference, a foreignObject.
        {"data": b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
         "filename": "logo.svg"},
        {"data": b'<svg xmlns="http://www.w3.org/2000/svg">'
                 b'<image href="https://evil.example/x.png"/></svg>', "filename": "logo.svg"},
        {"data": b'<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
         "filename": "logo.svg"},
        # PNG magic bytes and then nothing Pillow can decode.
        {"data": b"\x89PNG\r\n\x1a\n" + b"\x00" * 64, "filename": "logo.png"},
    ],
)
def test_the_refusals_name_their_reason(kwargs):
    with pytest.raises(branding.UploadRefused) as refused:
        branding.prepare(**kwargs)
    assert reasons(refused.value)[0] in {
        "too_large", "not_image", "raster_too_small", "svg_refused", "corrupt",
    }


def test_the_svg_refusal_carries_the_offending_detail():
    with pytest.raises(branding.UploadRefused) as refused:
        branding.prepare(b'<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
                         filename="logo.svg")
    assert reasons(refused.value) == ["svg_refused"]
    assert "script" in refused.value.problems[0].detail


def test_the_file_type_is_sniffed_from_the_bytes_not_the_name():
    with pytest.raises(branding.UploadRefused):
        branding.prepare(SVG, filename="logo.png")          # an SVG called PNG
    with pytest.raises(branding.UploadRefused):
        branding.prepare(png(256, 256), filename="logo.svg")  # a PNG called SVG


def test_a_decompression_bomb_is_refused(monkeypatch):
    """A tiny file can declare enormous dimensions; a logo never needs that many pixels."""
    monkeypatch.setattr(branding, "MAX_PIXELS", 1000)
    with pytest.raises(branding.UploadRefused) as refused:
        branding.prepare(png(300, 300), filename="logo.png")
    assert reasons(refused.value) == ["raster_too_large"]


def test_base64_is_decoded_tolerantly_and_junk_is_refused():
    import base64

    assert branding.decode(base64.b64encode(SVG).decode()) == SVG
    assert branding.decode("\n " + base64.b64encode(SVG).decode() + "\n") == SVG
    with pytest.raises(branding.UploadRefused) as refused:
        branding.decode("not base64 !!!")
    assert reasons(refused.value) == ["corrupt"]
