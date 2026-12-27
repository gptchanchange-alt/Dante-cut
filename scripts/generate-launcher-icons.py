#!/usr/bin/env python3
"""Generate Dante Cut launcher, adaptive, monochrome, splash, and favicon assets."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"

BG = (11, 13, 16, 255)
TEAL = (124, 219, 213, 255)
TEAL_DIM = (62, 140, 138, 255)
WHITE = (244, 247, 251, 255)
FILM = (28, 35, 45, 255)


def rounded_rect(draw: ImageDraw.ImageDraw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def draw_mark(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float, fill, hole=BG):
    # Film body
    w = int(220 * scale)
    h = int(150 * scale)
    left = cx - w // 2
    top = cy - h // 2
    rounded_rect(draw, (left, top, left + w, top + h), int(18 * scale), fill)

    # Sprocket holes
    hole_r = max(3, int(8 * scale))
    for i in range(5):
        y = top + int(18 * scale) + i * int(28 * scale)
        draw.ellipse((left + int(10 * scale) - hole_r, y - hole_r, left + int(10 * scale) + hole_r, y + hole_r), fill=hole)
        draw.ellipse(
            (left + w - int(10 * scale) - hole_r, y - hole_r, left + w - int(10 * scale) + hole_r, y + hole_r),
            fill=hole,
        )

    # Play triangle
    play = [
        (cx - int(18 * scale), cy - int(28 * scale)),
        (cx - int(18 * scale), cy + int(28 * scale)),
        (cx + int(30 * scale), cy),
    ]
    draw.polygon(play, fill=hole if fill != WHITE else BG)

    # Cut slash
    draw.line(
        (cx + int(48 * scale), cy - int(52 * scale), cx + int(78 * scale), cy - int(18 * scale)),
        fill=fill,
        width=max(4, int(10 * scale)),
    )


def make_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), BG)
    draw = ImageDraw.Draw(img)
    draw_mark(draw, size // 2, size // 2, size / 512, TEAL, hole=BG)
    return img


def make_foreground(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # Keep the mark inside the adaptive safe zone.
    draw_mark(draw, size // 2, size // 2, size / 640, TEAL, hole=(0, 0, 0, 0))
    return img


def make_background(size: int) -> Image.Image:
    return Image.new("RGBA", (size, size), BG)


def make_monochrome(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw_mark(draw, size // 2, size // 2, size / 640, WHITE, hole=(0, 0, 0, 0))
    return img


def make_splash(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw_mark(draw, size // 2, size // 2, size / 512, TEAL, hole=(0, 0, 0, 0))
    return img


def main() -> None:
    ASSETS.mkdir(exist_ok=True)
    make_icon(1024).save(ASSETS / "icon.png")
    make_foreground(1024).save(ASSETS / "android-icon-foreground.png")
    make_background(1024).save(ASSETS / "android-icon-background.png")
    make_monochrome(1024).save(ASSETS / "android-icon-monochrome.png")
    make_splash(512).save(ASSETS / "splash-icon.png")
    make_icon(48).save(ASSETS / "favicon.png")
    print("wrote launcher assets to", ASSETS)


if __name__ == "__main__":
    main()
