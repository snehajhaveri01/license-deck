#!/usr/bin/env python3
"""Generate deterministic, visibly fictional Licence Desk review documents."""

from pathlib import Path
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web" / "public" / "samples"

APPLICANTS = [
    (1, "Kavita Patel", "2001-03-14"),
    (2, "Jignesh Desai", "1998-07-22"),
    (3, "Hetal Shah", "2000-11-05"),
    (4, "Mehul Mehta", "1995-01-30"),
    (5, "Pooja Solanki", "2002-05-18"),
    (6, "Rakesh Chauhan", "1990-09-02"),
    (7, "Nirali Parmar", "1999-12-25"),
    (8, "Bhavesh Rana", "1997-04-11"),
    (9, "Dhara Joshi", "2003-02-08"),
    (10, "Kunal Trivedi", "1994-06-17"),
    (11, "Sejal Gandhi", "2000-08-29"),
    (12, "Vishal Vyas", "1996-10-03"),
    (13, "Krupa Modi", "2001-09-12"),
    (14, "Tejas Bhatt", "1993-03-21"),
    (15, "Riddhi Thakkar", "1999-05-07"),
    (16, "Harsh Kapadia", "2000-01-19"),
    (17, "Mansi Rathod", "1998-11-11"),
    (18, "Parth Dave", "2002-07-04"),
    (19, "Foram Vora", "1997-12-01"),
    (20, "Chirag Zaveri", "1992-02-14"),
]

RESUBMITTED_IDS = {3, 9, 12}
BLUR_CURRENT_IDS = {4, 9}
BLUR_PREVIOUS_IDS = {3, 9}

BLUE = (29, 78, 216)
BLACK = (20, 22, 31)
MUTED = (90, 96, 114)
PALE = (234, 240, 255)
SAMPLE_RED = (178, 38, 48)


def font(size: int, bold: bool = False):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


def save_photo(app_id: int, name: str, path: Path):
    palette = ["#dce8ff", "#e7eaf2", "#d9f0ef", "#fae8d8", "#eee1ff"]
    image = Image.new("RGB", (640, 800), palette[(app_id - 1) % len(palette)])
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((25, 25, 615, 775), radius=24, fill="white", outline=BLUE, width=5)
    draw.text((50, 50), "SAMPLE PHOTO", font=font(30, True), fill=BLUE)
    draw.text((50, 94), "NOT A REAL PERSON", font=font(20, True), fill=SAMPLE_RED)

    # Abstract head-and-shoulders silhouette; deliberately not a generated face.
    center_x = 320 + ((app_id % 3) - 1) * 12
    draw.ellipse((center_x - 92, 185, center_x + 92, 369), fill=(80, 87, 105))
    draw.rectangle((center_x - 48, 342, center_x + 48, 430), fill=(80, 87, 105))
    draw.ellipse((center_x - 230, 390, center_x + 230, 775), fill=BLUE)
    draw.polygon([(center_x - 54, 411), (center_x, 468), (center_x + 54, 411)], fill="white")
    draw.text((55, 700), "FICTIONAL DEMO RECORD", font=font(22, True), fill=BLACK)
    draw.text((55, 735), f"Applicant {app_id:02d} · {name}", font=font(19), fill=MUTED)
    image.save(path, quality=94)


def save_card(app_id: int, name: str, dob: str, path: Path):
    card_name = "Jignesh K Desai" if app_id == 2 else name
    card_dob = "1990-02-14" if app_id == 20 else dob
    image = Image.new("RGB", (1200, 760), "white")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((18, 18, 1182, 742), radius=24, outline=BLUE, width=8, fill="white")
    draw.rectangle((22, 22, 1178, 152), fill=PALE)
    draw.text((60, 42), "LICENCE DESK · SAMPLE IDENTITY CARD", font=font(37, True), fill=BLUE)
    draw.text((60, 96), "FICTIONAL DEMO DOCUMENT · NOT GOVERNMENT ISSUED", font=font(24, True), fill=SAMPLE_RED)

    # A simple geometric symbol avoids real agency seals or copied official artwork.
    draw.ellipse((1010, 42, 1125, 157), outline=BLUE, width=7)
    draw.line((1030, 99, 1105, 99), fill=BLUE, width=6)
    draw.line((1067, 62, 1067, 137), fill=BLUE, width=6)

    draw.text((62, 212), "NAME:", font=font(28, True), fill=MUTED)
    draw.text((62, 254), card_name, font=font(43, True), fill=BLACK)
    draw.text((62, 354), "DATE OF BIRTH:", font=font(28, True), fill=MUTED)
    draw.text((62, 396), card_dob, font=font(42, True), fill=BLACK)
    fake_last4 = 7000 + app_id
    draw.text((62, 496), "MASKED DEMO NUMBER:", font=font(28, True), fill=MUTED)
    draw.text((62, 538), f"XXXX XXXX XXXX {fake_last4}", font=font(40, True), fill=BLACK)
    draw.text((62, 660), "SAMPLE · NOT VALID FOR IDENTIFICATION", font=font(28, True), fill=SAMPLE_RED)

    rng = random.Random(app_id)
    # Decorative blocks only; this is intentionally not a machine-readable QR code.
    for row in range(9):
        for col in range(9):
            if rng.random() > 0.48:
                x, y = 930 + col * 22, 470 + row * 22
                draw.rectangle((x, y, x + 14, y + 14), fill=BLACK)
    draw.text((918, 680), "DECORATION ONLY", font=font(16, True), fill=MUTED)
    image.save(path, quality=95)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for app_id, name, dob in APPLICANTS:
        current = OUTPUT / f"photo-{app_id}.jpg"
        save_photo(app_id, name, current)
        if app_id in BLUR_CURRENT_IDS:
            image = Image.open(current).filter(ImageFilter.GaussianBlur(radius=8))
            image.save(current, quality=88)
        if app_id in RESUBMITTED_IDS:
            previous = OUTPUT / f"photo-{app_id}-before.jpg"
            save_photo(app_id, name, previous)
            if app_id in BLUR_PREVIOUS_IDS:
                image = Image.open(previous).filter(ImageFilter.GaussianBlur(radius=8))
                image.save(previous, quality=88)
        save_card(app_id, name, dob, OUTPUT / f"aadhaar-{app_id}.jpg")
    print(f"Generated 20 synthetic cards and {20 + len(RESUBMITTED_IDS)} placeholder photos in {OUTPUT}")


if __name__ == "__main__":
    main()
