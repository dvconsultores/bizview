"""Conservative transcript normalization (feature 069)."""
from app.voice.normalize import normalize


def test_accents_case_and_punctuation_are_folded():
    assert normalize("  Filtra por BIOLÓGICOS Forte! ") == "filtra por biologicos forte"


def test_command_variants_are_repaired_but_values_are_not():
    assert normalize("filtrame por Biologicos Forte") == "filtra por biologicos forte"
    assert normalize("mostrame los datos") == "muestra los datos"
    assert normalize("muéstrame ventas por marca") == "muestrame ventas por marca"


def test_polite_wrappers_and_commas_are_removed_without_losing_values():
    assert normalize("Por favor, quiero ver reveex, calbos") == "reveex y calbos"
    assert normalize("necesito que me muestres marca reveex") == "muestra marca reveex"
