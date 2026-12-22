"""Temporary: the walked copy says when the cover rises, the page turns and the cover lifts."""
from pathlib import Path
import sys
root = Path(sys.argv[1])
for name, old, new in (
    ("hooks/useOrientation.ts", "    store.set(orientationCoverAtom, true);", "    store.set(orientationCoverAtom, true); console.log('COVER up');"),
    ("hooks/useOrientation.ts", "  await applyAppOrientation();\n};", "  console.log('COVER lock'); await applyAppOrientation();\n};"),
    ("features/player/OrientationCover.tsx", "    if (!covering) return;", "    console.log('COVER effect', covering, upright); if (!covering) return;"),
):
    path = root / name
    text = path.read_text()
    assert text.count(old) == 1, name
    path.write_text(text.replace(old, new))
