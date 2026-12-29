"""Checks one run of the nightly agent, and writes the SQL files that save it.

Usage: python3 agent/prepare.py RUN.json
"""
import json
import re
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / ".claude/skills/nikud"))
from check import problems as nikud_problems  # noqa: E402

ART = (ROOT / "docs/js/art.js").read_text(encoding="utf-8")
DECISIONS = {"skip": None, "content": None, "content_and_email": "email_draft", "content_and_event": "calendar_event"}
MAX_STORIES = 3
MAX_CONTENTS = 2
MAX_LINE = 260


def names_in(block):
    return set(re.findall(r"^  (\w+):", ART.split(f"const {block} = {{")[1].split("\n};")[0], re.M))


PICTURES, BACKDROPS = names_in("PICTURES"), names_in("BACKDROPS")


def lines_of(kind, body):
    if kind == "podcast":
        return body["lines"]
    if kind == "story":
        return body["paragraphs"]
    return [line for panel in body["panels"] for line in (panel.get("caption"), panel.get("speech")) if line]


def check_scene(scene):
    if not scene:
        yield "a drawing is missing"
        return
    if scene.get("backdrop") not in BACKDROPS:
        yield f"no such backdrop: {scene.get('backdrop')}. There are: {sorted(BACKDROPS)}"
    if not scene.get("pictures"):
        yield "a drawing without pictures"
    for picture in scene.get("pictures", []):
        if picture.get("name") not in PICTURES:
            yield f"no such picture: {picture.get('name')}. There are: {sorted(PICTURES)}"


def check_content(content):
    kind, body = content["kind"], content["body"]
    if kind not in ("podcast", "story", "comic"):
        yield f"no such kind: {kind}"
        return
    if kind == "comic":
        if len(body["panels"]) != 4 or not body.get("picture_prompt"):
            yield "a comic needs 4 panels and a picture_prompt"
        for panel in body["panels"]:
            if not panel.get("alt"):
                yield "a panel has no alt"
            if "image" in panel:
                yield "a new comic has no image yet"
            yield from check_scene(panel.get("scene"))
    shown, spoken = lines_of(kind, body), content["spoken"]
    if len(shown) != len(spoken):
        yield f"{kind}: {len(shown)} lines on the page, {len(spoken)} to speak"
        return
    for number, (line, said) in enumerate(zip(shown, spoken), 1):
        if len(line) > MAX_LINE:
            yield f"{kind}, line {number}: longer than {MAX_LINE} letters"
        for problem in nikud_problems(line, said):
            yield f"{kind}, line {number}: {problem}\n    {said}"


def check_decision(d):
    if d["decision"] not in DECISIONS:
        yield f"no such decision: {d['decision']}"
        return
    if not d["url"].startswith("https://"):
        yield "the url must start with https://"
    if not d.get("reason"):
        yield "no reason"
    action = d.get("action") or {}
    if action.get("type") != DECISIONS[d["decision"]]:
        yield "the action does not match the decision"
    if "@" in json.dumps(action):
        yield "the log is public, so an action has no email address"
    if (d["decision"] == "skip") == ("item" in d):
        yield "a skipped article has no item, and any other article must have one"
    if "item" not in d:
        return
    item = d["item"]
    for field, limit in (("title", 120), ("summary", 300), ("takeaway", 300), ("source_name", 100)):
        if not item.get(field) or len(item[field]) > limit:
            yield f"{field} is missing or longer than {limit}"
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", item.get("slug", "")):
        yield "the slug may have only a-z, 0-9 and single hyphens"
    if item.get("severity") not in ("urgent", "interesting", "study"):
        yield "no such severity"
    if not (item.get("cover") or {}).get("alt"):
        yield "the cover has no alt"
    yield from check_scene(item.get("cover"))
    kinds = [content["kind"] for content in item.get("contents", [])]
    if not kinds or len(kinds) > MAX_CONTENTS or len(set(kinds)) != len(kinds):
        yield f"a story has 1 to {MAX_CONTENTS} different contents"
    if set(kinds) - set(d.get("skills", [])) or "nikud" not in d.get("skills", []):
        yield "skills must name the skill of every content, and nikud"
    for content in item.get("contents", []):
        yield from check_content(content)


def main():
    path = Path(sys.argv[1])
    run = json.loads(path.read_text(encoding="utf-8"))
    run_id, decisions = str(uuid.UUID(run["run_id"])), run["decisions"]
    found = []
    if not decisions:
        found.append("no decisions. A quiet night is also logged, as skipped articles")
    stories = [d for d in decisions if "item" in d]
    if len(stories) > MAX_STORIES:
        found.append(f"more than {MAX_STORIES} stories")
    if stories and not any(c["kind"] == "podcast" for d in stories for c in d["item"]["contents"]):
        found.append("no story has a podcast")
    urls = [d["url"] for d in decisions]
    if len(set(urls)) != len(urls):
        found.append("the same url appears twice")
    for d in decisions:
        found += [f"{d['title']}: {problem}" for problem in check_decision(d)]
    if found:
        print("\n".join(found), "\nFAILED")
        sys.exit(1)

    # One file for each story and one for all the skipped articles, so that each is short enough to send.
    parts = [[d] for d in stories] + [[d for d in decisions if "item" not in d]]
    for number, part in enumerate(filter(None, parts), 1):
        text = json.dumps(part, ensure_ascii=False, separators=(",", ":"))
        mark = f"$z{uuid.uuid4().hex}$"  # Unguessable, so text from an article cannot end the string.
        out = path.with_name(f"{path.stem}-{number}.sql")
        out.write_text(f"select public.publish_decisions('{run_id}', {mark}{text}{mark}::jsonb);\n", encoding="utf-8")
        print(out)
    print("OK")


if __name__ == "__main__":
    main()
