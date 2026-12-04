"""Feature 068b: the PDF slice labels use the same contrast rule as the web."""
from app.reports.palette import PRESET_IDS, contrast_ratio, label_ink, report_palette


def test_every_builtin_palette_label_reaches_4_5_or_gets_a_pill():
    for preset in PRESET_IDS:
        palette = report_palette(preset)
        for color in palette.series:
            ink, pill = label_ink(color)
            if pill:
                assert ink.red == ink.green == ink.blue == 1
            else:
                assert contrast_ratio(color, ink) >= 4.5, (preset, color, ink)
