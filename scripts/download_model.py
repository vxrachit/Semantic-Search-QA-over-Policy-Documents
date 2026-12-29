import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from app.config import EMBED_DIR, EMBED_MODEL
from app.embeddings import MODEL_FILES, REVISION


def main():
    for filename in MODEL_FILES:
        destination = EMBED_DIR / filename
        if destination.is_file():
            continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary_path = None
        try:
            with urlopen(f"https://huggingface.co/{EMBED_MODEL}/resolve/{REVISION}/{filename}", timeout=60) as source:
                with NamedTemporaryFile(dir=destination.parent, delete=False) as output:
                    temporary_path = Path(output.name)
                    shutil.copyfileobj(source, output)
            temporary_path.replace(destination)
        finally:
            if temporary_path is not None:
                temporary_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
