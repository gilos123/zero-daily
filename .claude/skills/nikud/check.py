"""Checks that lines with nikud are the same text as the lines on the site.

Usage: python3 check.py FILE, where FILE holds [{"shown": [line], "spoken": [line]}].
"""
import json
import re
import sys
from pathlib import Path

NIKUD = re.compile("[\u05b0-\u05bc\u05c1\u05c2\u05c7]")
SHIN_DOTS = "\u05c1\u05c2"
LETTER = "\u05d0-\u05ea"


def replacements():
    """The second table in words.md: what may be written with other letters."""
    text = (Path(__file__).parent / "words.md").read_text(encoding="utf-8")
    rows = re.findall(r"^\| ([^|]+) \| ([^|]+) \|$", text.split("## נכתב אחרת להקראה")[1], re.M)
    return {shown: spoken for shown, spoken in rows if shown not in ("באתר", "---")}


def problems(shown, spoken):
    expected = shown
    for word, instead in replacements().items():
        expected = re.sub(rf"(?<![A-Za-z]){re.escape(word)}(?![A-Za-z])", instead, expected)
    if NIKUD.sub("", spoken) != NIKUD.sub("", expected):
        yield "the letters are not the same as on the site"
    if re.search(rf"(?:^|[^{LETTER}\u05b0-\u05c7])[\u05b0-\u05c7]", spoken):
        yield "a nikud mark is not on a letter"
    for word in re.findall(rf"[{LETTER}\u05b0-\u05c7]+", spoken):
        if NIKUD.search(word) and re.search(rf"ש(?![\u05b0-\u05bc\u05c7]*[{SHIN_DOTS}])", word):
            yield f"ש without a dot in {word}"


def main():
    failed = False
    for number, content in enumerate(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), 1):
        shown, spoken = content["shown"], content["spoken"]
        if len(shown) != len(spoken):
            print(f"content {number}: {len(shown)} lines on the site, {len(spoken)} to speak")
            failed = True
            continue
        for line, pair in enumerate(zip(shown, spoken), 1):
            for problem in problems(*pair):
                print(f"content {number}, line {line}: {problem}\n  {pair[1]}")
                failed = True
    print("FAILED" if failed else "OK")
    sys.exit(failed)


if __name__ == "__main__":
    main()
