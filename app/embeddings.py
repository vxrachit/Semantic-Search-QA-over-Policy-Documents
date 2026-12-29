from functools import lru_cache
from importlib import import_module

from threading import Lock

from .config import EMBED_BATCH_SIZE, EMBED_DIM, EMBED_DIR

REVISION = "c9745ed1d9f207416be6d2e6f8de32d1f16199bf"
MODEL_FILES = ("tokenizer.json", "onnx/model.onnx")
_model_lock = Lock()


class EmbeddingUnavailable(RuntimeError):
    pass


def model_files():
    return tuple(EMBED_DIR / file for file in MODEL_FILES)


def check_model_files():
    for path in model_files():
        try:
            with path.open("rb") as model_file:
                if not model_file.read(1):
                    raise OSError("Empty model file")
        except OSError as exc:
            raise EmbeddingUnavailable(f"MiniLM model file is missing, empty, or unreadable: {path.name}") from exc


@lru_cache(maxsize=1)
def check_embedding_dependencies():
    for name in ("numpy", "onnxruntime", "tokenizers"):
        try:
            import_module(name)
        except (ImportError, OSError) as exc:
            raise EmbeddingUnavailable(f"MiniLM dependency {name} failed to import in this Python environment") from exc


@lru_cache(maxsize=1)
def _load_model():
    check_model_files()
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tokenizer_path, model_path = model_files()
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    tokenizer.enable_truncation(max_length=256)
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id("[PAD]"))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False
    session = ort.InferenceSession(str(model_path), sess_options=options, providers=["CPUExecutionProvider"])
    return tokenizer, session


def embed(texts: list[str]) -> list[list[float]]:
    import numpy as np

    with _model_lock:
        tokenizer, session = _load_model()
        vectors = []
        for start in range(0, len(texts), EMBED_BATCH_SIZE):
            tokens = tokenizer.encode_batch(texts[start:start + EMBED_BATCH_SIZE])
            inputs = {
                "input_ids": np.asarray([token.ids for token in tokens], dtype=np.int64),
                "attention_mask": np.asarray([token.attention_mask for token in tokens], dtype=np.int64),
                "token_type_ids": np.asarray([token.type_ids for token in tokens], dtype=np.int64),
            }
            hidden, = session.run(["last_hidden_state"], {node.name: inputs[node.name] for node in session.get_inputs()})
            mask = inputs["attention_mask"][..., None]
            pooled = (hidden * mask.astype(np.float32)).sum(axis=1) / mask.sum(axis=1).astype(np.float32)
            norms = np.linalg.norm(pooled, axis=1, keepdims=True)
            if pooled.shape[1] != EMBED_DIM or not np.isfinite(pooled).all() or (norms == 0).any():
                raise ValueError("Invalid MiniLM embedding")
            vectors.extend((pooled / norms).tolist())
    return vectors
