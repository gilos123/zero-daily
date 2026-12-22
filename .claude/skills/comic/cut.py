"""Cuts a comic page of 2x2 panels into four pictures for the site, in Hebrew reading order.

Usage: python3 cut.py IMAGE SLUG [FOLDER]
"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 800  # Width and height of a picture on the site.
FRAME = 0.018  # The part of a panel's side that a hand-drawn frame may take.


def white_lines(gray):
    """For each row: is it white from side to side?"""
    return (gray.std(axis=1) < 14) & (gray.mean(axis=1) > 200)


def find_gap(gray):
    """The first and last row of the gap that is nearest to the middle."""
    height = len(gray)
    white = white_lines(gray)
    gaps, start = [], None
    for y in range(int(height * 0.35), int(height * 0.65) + 1):
        if white[y] and start is None:
            start = y
        if not white[y] and start is not None:
            gaps.append((start, y - 1))
            start = None
    if not gaps:
        sys.exit("There is no clear white gap between the panels. Ask for a new picture.")
    return min(gaps, key=lambda gap: abs(sum(gap) / 2 - height / 2))


def trim(gray):
    """How many rows at the top belong to the white margin and to the drawn frame."""
    white = white_lines(gray)
    margin = 0
    while margin < len(gray) * 0.2 and white[margin]:
        margin += 1
    return margin + round(len(gray) * FRAME)


def panel(page, box):
    """One panel, without its margin and frame, as a square."""
    left, top, right, bottom = box
    gray = np.asarray(page.convert("L"), dtype=float)[top:bottom, left:right]
    left, right = left + trim(gray.T), right - trim(gray.T[::-1])
    top, bottom = top + trim(gray), bottom - trim(gray[::-1])
    width, height = right - left, bottom - top
    if min(width, height) < 0.7 * max(width, height):
        sys.exit(f"A panel is {width}x{height}, which is not close to a square. Ask for a new picture.")
    side = min(width, height)
    x, y = left + (width - side) // 2, top + (height - side) // 2
    return page.crop((x, y, x + side, y + side)).resize((SIZE, SIZE), Image.LANCZOS)


def main():
    source, slug = sys.argv[1], sys.argv[2]
    folder = Path(sys.argv[3] if len(sys.argv) > 3 else "docs/img/comics")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
        sys.exit("The slug may hold only small letters, digits and hyphens.")
    page = Image.open(source).convert("RGB")
    gray = np.asarray(page.convert("L"), dtype=float)

    upper_end, lower_start = find_gap(gray)
    boxes = []
    for top, bottom in ((0, upper_end), (lower_start + 1, page.height)):
        # Each row has its own gap, because the panels are not always the same width.
        left_end, right_start = find_gap(gray[top:bottom].T)
        boxes += [(right_start + 1, top, page.width, bottom), (0, top, left_end, bottom)]

    folder.mkdir(parents=True, exist_ok=True)
    for number, box in enumerate(boxes, 1):
        target = folder / f"{slug}-{number}.webp"
        panel(page, box).save(target, quality=82, method=6)
        print(target, f"{target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
