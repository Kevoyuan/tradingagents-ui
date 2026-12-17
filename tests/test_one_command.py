from pathlib import Path


def test_quickstart_exists_in_both_languages():
    root = Path(__file__).resolve().parents[1]
    launcher = root / "scripts" / "quickstart.sh"
    assert launcher.is_file()
    for name in ("README.md", "README_zh.md"):
        readme = (root / name).read_text()
        assert "main/scripts/quickstart.sh" in readme
        assert readme.index("main/scripts/quickstart.sh") < readme.index("git clone")
