from functools import cache

from PIL import Image


def read_picture(picture: Image.Image) -> str:
    result = load_engine()(picture)
    return "\n".join(result.txts or ())


@cache
def load_engine():
    from rapidocr import RapidOCR

    return RapidOCR(params={"Global.log_level": "error"})
