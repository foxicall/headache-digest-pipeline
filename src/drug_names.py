"""Use verified English equivalents for known Chinese drug names."""

from functools import lru_cache
import json
from pathlib import Path
import re

from src.models import StructuredSummary

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
HAN = re.compile(r"[\u3400-\u9fff]")


@lru_cache(maxsize=1)
def _drug_aliases():
    aliases = json.loads((DATA_DIR / "drug_name_aliases.json").read_text(encoding="utf-8"))
    mechanisms = json.loads((DATA_DIR / "drug_mechanisms.json").read_text(encoding="utf-8"))
    for drug in mechanisms:
        for alias in drug["aliases"]:
            if HAN.search(alias):
                aliases.setdefault(alias, drug["name"])
    # Match a salt or combination before a shorter name contained in it.
    pattern = re.compile("|".join(re.escape(alias) for alias in sorted(aliases, key=len, reverse=True)))
    return pattern, aliases


def normalize_summary_drug_names(summary: StructuredSummary) -> StructuredSummary:
    pattern, aliases = _drug_aliases()

    def normalize(text):
        def replacement(match):
            start, end = match.span()
            before = " " if start and text[start - 1].isalnum() else ""
            after = " " if end < len(text) and text[end].isalnum() else ""
            return before + aliases[match[0]] + after

        return pattern.sub(replacement, text)

    values = {
        key: [normalize(item) for item in value] if isinstance(value, list) else normalize(value)
        for key, value in summary.model_dump().items()
    }
    return StructuredSummary.model_validate(values)
