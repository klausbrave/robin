from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parent.parent
fonts = Path("/System/Library/Fonts/Supplemental")


def font(name, size):
    try:
        return ImageFont.truetype(str(fonts / name), size)
    except OSError:
        return ImageFont.load_default(size=size)


paper = (239, 237, 227)
ink = (39, 48, 42)
grey = (84, 92, 79)
im = Image.new("RGB", (2000, 838), paper)
d = ImageDraw.Draw(im)
d.text((32, 15), "European robin skull", font=font("Georgia.ttf", 52), fill=ink)
d.text(
    (34, 86),
    "Erithacus rubecula    /    Specimen DK03, Białowieża Forest, 2014",
    font=font("Arial.ttf", 24),
    fill=grey,
)
for i, title in enumerate(("Lateral", "Dorsal oblique")):
    x = 32 + i * 976
    im.paste(Image.open("/tmp/robin-study/skull%d.png" % i).convert("RGB"), (x, 137))
    d.text((x + 22, 157), title, font=font("Arial.ttf", 24), fill=(231, 231, 221))
    # Each ortho field is 41 mm across 960 pixels, independent of focal depth.
    start = x + 800
    y = 697
    end = start + round(960 * 5 / 41)
    color = (231, 231, 221)
    d.line((start, y, end, y), fill=color, width=3)
    d.line((start, y - 5, start, y + 2), fill=color, width=2)
    d.line((end, y - 5, end, y + 2), fill=color, width=2)
    d.text(
        ((start + end) / 2, y - 7),
        "5 mm",
        font=font("Arial.ttf", 20),
        fill=color,
        anchor="mb",
    )
d.text(
    (32, 758),
    "Micro-CT surface from the Dominika Koprowska collection. Mammal Research Institute, Polish Academy of Sciences (2022).",
    font=font("Arial.ttf", 22),
    fill=ink,
)
d.text(
    (32, 794),
    "Decimated surface, native scale.    doi.org/10.48370/OFD/NZ9SXX    ·    CC BY 4.0",
    font=font("Arial.ttf", 19),
    fill=grey,
)
im.save(root / "renders" / "Skull study.jpg", quality=96)
