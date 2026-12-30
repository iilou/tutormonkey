from collections.abc import Callable
from io import BytesIO
from math import radians, tan
from random import Random

import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageFilter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

SCAN_DPI = 150
POINTS_PER_INCH = 72
JPEG_QUALITY = 85
MAX_ROTATION = 2.0
MAX_SKEW = 1.0
SCALE_RANGE = (0.92, 1.08)
BLUR_RANGE = (0.3, 0.7)


def scan(pdf: bytes, title: str) -> bytes:
    return photograph_pages(pdf, title, lambda picture, page_number: picture)


def scan_distorted(pdf: bytes, title: str) -> bytes:
    return photograph_pages(pdf, title, lambda picture, page_number: distort(picture, Random(f"{title}-{page_number}")))


def photograph_pages(pdf: bytes, title: str, change: Callable[[Image.Image, int], Image.Image]) -> bytes:
    output = BytesIO()
    canvas = Canvas(output, invariant=1)
    canvas.setTitle(title)
    document = pdfium.PdfDocument(pdf)
    for page_number, page in enumerate(document, start=1):
        picture = page.render(scale=SCAN_DPI / POINTS_PER_INCH).to_pil().convert("RGB")
        jpeg = BytesIO()
        change(picture, page_number).save(jpeg, "JPEG", quality=JPEG_QUALITY)
        jpeg.seek(0)
        size = page.get_size()
        canvas.setPageSize(size)
        canvas.drawImage(ImageReader(jpeg), 0, 0, *size)
        canvas.showPage()
    canvas.save()
    return output.getvalue()


def distort(picture: Image.Image, random: Random) -> Image.Image:
    angle = radians(random.uniform(-MAX_ROTATION, MAX_ROTATION))
    skew = tan(radians(random.uniform(-MAX_SKEW, MAX_SKEW)))
    scale = random.uniform(*SCALE_RANGE)
    blur = random.uniform(*BLUR_RANGE)
    rotation = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
    to_source = np.linalg.inv(scale * rotation @ np.array([[1, skew], [0, 1]]))
    centre = np.array(picture.size) / 2
    offset = centre - to_source @ centre
    coefficients = (*to_source[0], offset[0], *to_source[1], offset[1])
    bent = picture.transform(
        picture.size, Image.Transform.AFFINE, coefficients, Image.Resampling.BICUBIC, fillcolor="white"
    )
    return bent.filter(ImageFilter.GaussianBlur(blur))
