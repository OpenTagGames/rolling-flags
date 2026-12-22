"""python3 bench/chart.py: reads bench/results.json, prints the table of the README and draws media/speed.svg."""
import json
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent.parent
rows = json.loads((HERE / "bench/results.json").read_text())["rows"]
LANGUAGES = (("TypeScript", "#3178c6"), ("Rust", "#c4572a"))


def two(n):
    """two digits are enough: 1187 is 1200"""
    n = float(f"{n:.2g}")
    return f"{n:,.0f}" if n >= 10 else f"{n:g}"


def pair(row, what):
    """the medians of both versions, or nothing when they are no fair comparison"""
    if what in row["uneven"] + row.get("shared", []):
        return None
    return [median(row[what][name]) for name, _ in LANGUAGES]


print("| In the room | Rooms on one core, TypeScript | Rooms on one core, Rust | Memory a room, TypeScript | Memory a room, Rust |")
print("|---|---|---|---|---|")
for row in rows:
    cells = [row["name"]]
    for what, unit in (("rooms", ""), ("memory", " MB")):
        numbers = pair(row, what)
        cells += [two(n) + unit for n in numbers] if numbers else ["no fair number" if what in row.get("shared", []) else "too uneven"] * 2
    print("| " + " | ".join(cells) + " |")

svg, top = [], 0
for what, unit, title in (("rooms", "", "Rooms on one core, more is better"), ("memory", " MB", "Memory a room, less is better")):
    drawn = [(row["name"], pair(row, what)) for row in rows if pair(row, what)]
    longest = max(max(numbers) for _, numbers in drawn)
    svg.append(f'<text x="20" y="{top + 30}" font-size="16" font-weight="bold" fill="#222">{title}</text>')
    top += 50
    for name, numbers in drawn:
        svg.append(f'<text x="20" y="{top + 26}" fill="#222">{name}</text>')
        for k, ((label, color), n) in enumerate(zip(LANGUAGES, numbers)):
            width = 300 * n / longest
            svg.append(f'<rect x="230" y="{top + 22 * k}" width="{width:.1f}" height="18" rx="3" fill="{color}"/>')
            svg.append(f'<text x="{236 + width:.1f}" y="{top + 14 + 22 * k}" fill="#222">{label}, {two(n)}{unit}</text>')
        top += 58
head = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 {top + 6}" font-family="sans-serif" font-size="14" role="img" aria-label="Rooms on one core and memory a room, TypeScript against Rust">',
        f'<rect width="720" height="{top + 6}" rx="8" fill="#fff"/>']
(HERE / "media/speed.svg").write_text("\n".join(head + svg + ["</svg>"]) + "\n")
