# Fetch a GitHub issue's public page and write it out as markdown.
#
# The REST API returns 403 from this network, but the issue page embeds its data as
# JSON in <script type="application/json" data-target="react-app.embeddedData">,
# which is what this reads.
#
#   python fetch-issue.py <issue-url> <out.md> [extra-note-file]
import html
import json
import re
import sys
import urllib.request

url = sys.argv[1]
out_path = sys.argv[2]
note_path = sys.argv[3] if len(sys.argv) > 3 else None

req = urllib.request.Request(
    url,
    headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
    },
)
raw = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", errors="replace")

blocks = re.findall(
    r'<script type="application/json" data-target="react-app\.embeddedData">(.*?)</script>',
    raw,
    re.S,
)
if not blocks:
    raise SystemExit("no embeddedData block found — the page layout may have changed")

data = json.loads(html.unescape(blocks[0]))


def find_issue_dict(node):
    """The issue object is the one dict carrying both a title and an author."""
    if isinstance(node, dict):
        if "title" in node and "author" in node and isinstance(node.get("title"), str):
            return node
        for v in node.values():
            hit = find_issue_dict(v)
            if hit is not None:
                return hit
    elif isinstance(node, list):
        for v in node:
            hit = find_issue_dict(v)
            if hit is not None:
                return hit
    return None


issue = find_issue_dict(data) or {}
title = issue.get("title") or "(title not found)"
state = (issue.get("state") or "?").upper()
author = (issue.get("author") or {}).get("login") or "?"
created = issue.get("createdAt") or "?"
number = issue.get("number") or "?"
labels = [l.get("name") for l in (issue.get("labels") or []) if isinstance(l, dict)]
body_html = issue.get("bodyHTML") or ""


def html_to_text(source: str) -> str:
    """Convert GitHub's rendered body HTML to text.

    Whitespace is handled by HTML semantics, not by the raw markup: to a browser
    every run of whitespace is a single space, and only block-level elements
    introduce breaks. GitHub wraps its `<p>` content at ~80 columns, so honouring
    the raw newlines would split every paragraph into blank-line-separated lines.

    So: mark the real break points with sentinels first, collapse *all* whitespace
    afterwards, then expand the sentinels. Inline newlines can then never be
    mistaken for paragraph breaks.
    """
    PARA = "\x01P\x01"
    BREAK = "\x01B\x01"
    blocks_kept: list[str] = []

    def stash(match: re.Match) -> str:
        code = re.sub(r"<[^>]+>", "", match.group(1))
        blocks_kept.append(html.unescape(code).strip("\n"))
        return f"\x00PRE{len(blocks_kept) - 1}\x00"

    # Protect <pre> bodies from whitespace collapsing and tag stripping.
    source = re.sub(r"<pre[^>]*>(.*?)</pre>", stash, source, flags=re.S)

    source = re.sub(r"<li[^>]*>", PARA + "- ", source)
    source = re.sub(r"<br\s*/?>", BREAK, source)
    source = re.sub(r"<h([1-6])[^>]*>", lambda m: PARA + "#" * (int(m.group(1)) + 1) + " ", source)
    # Inline emphasis and code keep their markup: the issue is full of identifiers
    # (`## Runtime`, `<system-reminder>`) that are ambiguous once flattened.
    source = re.sub(r"<code[^>]*>(.*?)</code>", lambda m: "`" + m.group(1) + "`", source, flags=re.S)
    source = re.sub(r"<(strong|b)[^>]*>(.*?)</\1>", r"**\2**", source, flags=re.S)
    source = re.sub(r"<(em|i)[^>]*>(.*?)</\1>", r"*\2*", source, flags=re.S)
    source = re.sub(r"</(p|div|h[1-6]|ul|ol|blockquote|tr|table)>", PARA, source)
    source = re.sub(r"</(td|th)>", " | ", source)
    source = re.sub(r"<[^>]+>", "", source)
    source = html.unescape(source)

    # Now every remaining whitespace run is inline -> collapse it to one space.
    source = re.sub(r"\s+", " ", source)
    source = re.sub(r" *" + re.escape(PARA) + r" *", "\n\n", source)
    source = re.sub(r" *" + re.escape(BREAK) + r" *", "\n", source)
    source = re.sub(r"[ \t]+$", "", source, flags=re.M)
    source = re.sub(r"\n{3,}", "\n\n", source)

    for i, code in enumerate(blocks_kept):
        source = source.replace(f"\x00PRE{i}\x00", f"\n```\n{code}\n```\n")

    return re.sub(r"\n{3,}", "\n\n", source).strip()


text = html_to_text(body_html)

header = [
    f"# {title}",
    "",
    "| | |",
    "|---|---|",
    "| 仓库 | chatboxai/chatbox |",
    f"| Issue | #{number} |",
    f"| 链接 | {url} |",
    f"| 状态 | {state} |",
    f"| 作者 | {author} |",
    f"| 创建时间 | {created} |",
]
if labels:
    header.append(f"| 标签 | {', '.join(labels)} |")
header += [
    "",
    "> 由 `.tools/tooling/fetch-issue.py` 从 issue 公开页面抓取。**正文为用户原文,逐字保留**,"
    "仅做 HTML→Markdown 的排版转换(未改动任何措辞)。",
    "",
    "---",
    "",
    text,
]

if note_path:
    with open(note_path, encoding="utf-8") as fh:
        header += ["", "---", "", fh.read().strip()]

with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
    fh.write("\n".join(header) + "\n")

print(f"written: {out_path}")
print(f"  title  : {title}")
print(f"  state  : {state}   author: {author}   created: {created}   labels: {labels or '(none)'}")
print(f"  body   : {len(text)} chars")
