PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"
GIF_SIGNATURES = (b"GIF87a", b"GIF89a")


def is_image(data: bytes) -> bool:
    is_png = data.startswith(PNG_SIGNATURE)
    is_jpeg = data.startswith(JPEG_SIGNATURE)
    is_gif = data.startswith(GIF_SIGNATURES)
    is_webp = data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return is_png or is_jpeg or is_gif or is_webp
