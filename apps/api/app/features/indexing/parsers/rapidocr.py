from functools import cache

from PIL import Image

from app.features.indexing.parsers.pages import Box, TextLine

THREADS = 4


def read_picture(picture: Image.Image) -> list[TextLine]:
    result = load_engine()(picture)
    if not result.txts:
        return []
    return [TextLine(text, surround(corners)) for text, corners in zip(result.txts, result.boxes, strict=True)]


def surround(corners) -> Box:
    across = [float(x) for x, _ in corners]
    down = [float(y) for _, y in corners]
    return Box(min(across), min(down), max(across), max(down))


@cache
def load_engine():
    from rapidocr import RapidOCR

    return RapidOCR(params={"Global.log_level": "error", "EngineConfig.onnxruntime.intra_op_num_threads": THREADS})
