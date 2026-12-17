"""Local configuration for a packaged desktop launch (not a LAN endpoint)."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path

from trade_ui.server.research_cli import valid_model

DESKTOP_PROVIDERS = {
    "deepseek": "DEEPSEEK_API_KEY",
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
}


class DesktopSetup:
    def __init__(self, path: Path) -> None:
        self.path = path

    @staticmethod
    def _valid(model: object, key: object) -> bool:
        return bool(
            isinstance(model, str) and model.split("/", 1)[0] in DESKTOP_PROVIDERS
            and valid_model(model) and isinstance(key, str)
            and 0 < len(key) <= 1024 and all(32 < ord(char) < 127 for char in key)
        )

    def snapshot(self) -> tuple[str, dict[str, str]]:
        try:
            obj = json.loads(self.path.read_text(encoding="utf-8"))
            model, key = obj["model"], obj["api_key"]
            if self._valid(model, key):
                return model, {DESKTOP_PROVIDERS[model.split("/", 1)[0]]: key}
        except (OSError, ValueError, KeyError, TypeError):
            pass
        return "", {}

    def status(self) -> dict[str, str | bool]:
        model, _ = self.snapshot()
        return {"configured": bool(model), "model": model}

    def save(self, model: object, key: object) -> None:
        if not self._valid(model, key):
            raise ValueError("Enter a supported provider/model and a valid API key.")
        self.path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.path.parent, prefix=".setup-", delete=False,
                                             mode="w", encoding="utf-8") as handle:
                temporary = Path(handle.name)
                json.dump({"model": model, "api_key": key}, handle)
            temporary.replace(self.path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
