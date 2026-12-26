"""Lightweight phone/WhatsApp prescription image normalization before Vision OCR."""

from __future__ import annotations

from io import BytesIO
from typing import Optional

MAX_EDGE = 1600
JPEG_QUALITY = 82
_EXIF_ORIENTATION = 274
_ORIENTATION_TRANSPOSE = {
    2: "FLIP_LEFT_RIGHT",
    3: "ROTATE_180",
    4: "FLIP_TOP_BOTTOM",
    5: "TRANSPOSE",
    6: "ROTATE_270",
    7: "TRANSVERSE",
    8: "ROTATE_90",
}


def _pil():
    from PIL import Image, ImageEnhance, ImageFilter, ImageOps

    return Image, ImageEnhance, ImageFilter, ImageOps


def _open_image(raw: bytes):
    Image, *_ = _pil()
    image = Image.open(BytesIO(raw))
    image.load()
    return image


def read_exif_orientation(raw: bytes) -> int:
    """Return the JPEG/TIFF EXIF orientation tag, or 1 when absent."""
    if not raw:
        return 1
    try:
        image = _open_image(raw)
        exif = image.getexif()
        value = int(exif.get(_EXIF_ORIENTATION) or 1)
        image.close()
        return value if 1 <= value <= 8 else 1
    except Exception:
        return 1


def auto_orient_image(image):
    """Apply EXIF orientation without keeping a second full-resolution copy."""
    _Image, _Enhance, _Filter, ImageOps = _pil()
    try:
        oriented = ImageOps.exif_transpose(image)
        return oriented if oriented is not None else image
    except Exception:
        return image


def auto_orient_image_bytes(raw: bytes) -> bytes:
    """Cheap upload-time orientation fix for phone photos. Leaves non-images unchanged."""
    if not raw or raw[:4] == b"%PDF":
        return raw
    try:
        image = _open_image(raw)
        oriented = auto_orient_image(image)
        if oriented is image and read_exif_orientation(raw) == 1:
            image.close()
            return raw
        fmt = (image.format or "JPEG").upper()
        buffer = BytesIO()
        save_kwargs = {"quality": 90, "optimize": True} if fmt in {"JPEG", "JPG"} else {}
        if oriented.mode not in {"RGB", "L"} and fmt in {"JPEG", "JPG"}:
            oriented = oriented.convert("RGB")
        oriented.save(buffer, format="JPEG" if fmt in {"JPEG", "JPG"} else fmt, **save_kwargs)
        image.close()
        if oriented is not image:
            oriented.close()
        return buffer.getvalue() or raw
    except Exception:
        return raw


def _downscale(image, max_edge: int = MAX_EDGE):
    width, height = image.size
    longest = max(width, height)
    if longest <= max_edge:
        return image
    scale = max_edge / float(longest)
    new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
    return image.resize(new_size)


def _normalize_tone_and_ink(image):
    """Contrast, mild denoise, and unsharp mask tuned for phone/WhatsApp prescriptions."""
    _Image, ImageEnhance, ImageFilter, ImageOps = _pil()
    if image.mode != "RGB":
        image = image.convert("RGB")
    # Autocontrast lifts faded thermal paper and WhatsApp compression without clipping stamps.
    toned = ImageOps.autocontrast(image, cutoff=1)
    toned = ImageEnhance.Contrast(toned).enhance(1.18)
    # Small median kernel removes JPEG mosquito noise while keeping handwriting edges.
    denoised = toned.filter(ImageFilter.MedianFilter(size=3))
    sharpened = denoised.filter(ImageFilter.UnsharpMask(radius=1.4, percent=135, threshold=2))
    sharpened = ImageEnhance.Sharpness(sharpened).enhance(1.25)
    return sharpened


def preprocess_for_vision(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    *,
    max_edge: int = MAX_EDGE,
) -> tuple[bytes, str]:
    """
    Normalize a page image for Vision OCR.

    Steps: decode → EXIF orient → downscale → contrast/denoise/sharpen → compact JPEG.
    Falls back to the original bytes if decoding fails.
    """
    if not image_bytes:
        return image_bytes, mime_type
    try:
        image = _open_image(image_bytes)
        image = auto_orient_image(image)
        image = _downscale(image, max_edge=max_edge)
        image = _normalize_tone_and_ink(image)
        buffer = BytesIO()
        image.save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True)
        image.close()
        payload = buffer.getvalue()
        if not payload:
            return image_bytes, mime_type
        return payload, "image/jpeg"
    except Exception:
        return image_bytes, mime_type


def pixmap_to_preprocessed_jpeg(pix, *, max_edge: int = MAX_EDGE) -> tuple[bytes, str]:
    """Convert a PyMuPDF pixmap to a preprocessed Vision JPEG without extra copies."""
    try:
        raw = pix.tobytes("jpeg")
        mime = "image/jpeg"
    except Exception:
        raw = pix.tobytes("png")
        mime = "image/png"
    return preprocess_for_vision(raw, mime, max_edge=max_edge)


def estimate_blur_score(image_bytes: bytes) -> Optional[float]:
    """Return a cheap variance-of-Laplacian style sharpness score for tests/diagnostics."""
    try:
        import numpy as np

        image = _open_image(image_bytes).convert("L")
        image = _downscale(image, max_edge=640)
        arr = np.asarray(image, dtype="float32")
        image.close()
        if arr.size < 16:
            return 0.0
        gy, gx = np.gradient(arr)
        return float(gx.var() + gy.var())
    except Exception:
        return None
