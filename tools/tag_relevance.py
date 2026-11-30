#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Relevanz-Markierungen (R1/R2/R3) im Lernstoff mit Geltungsbereich versehen.

Im Lernstoff stehen Plaketten wie <span class='rl r3'>R3</span> oder Text wie
"(R3, nicht geprüft)". Sie sagen nicht, wie weit sie reichen. Dieses Skript
schreibt den Geltungsbereich als Attribut data-r in das HTML, damit die App
Inhalte je Stufe ein- und ausblenden kann:

  Plakette in <h4>             -> <section class='rsec' data-r='N'> um h4 + Folgeabschnitt
  Plakette am Ende von <li>/<p>  -> data-r am <li>/<p>
  Plakette direkt nach dem
  führenden <strong> in <li>/<p> -> data-r am <li>/<p>
  "(RN)" in <h5> einer Karte   -> data-r an der Karte (div.gl-card)
  "(RN)" in <b> einer gl-box   -> data-r an der gl-box
  "(RN)" am Ende einer gl-row/
  gl-tile                      -> data-r an der Zeile/Kachel
  "(RN)" in <summary>          -> data-r am <details>

Alles, was sich nicht sicher zuordnen lässt, landet in der Prüfliste.

Aufruf:
  python3 tools/tag_relevance.py            # Bericht, keine Änderung
  python3 tools/tag_relevance.py --write    # automatische Markierungen schreiben
  python3 tools/tag_relevance.py --report md/r-filter-pruefliste.md

Das Skript ist wiederholbar: Bereits markierte Stellen werden übersprungen.
Mit --check (ohne --write) dient es als Prüfung für neuen Lernstoff.
"""
import json, re, sys, argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = {"de": ROOT / "js" / "reference.js", "en": ROOT / "js" / "reference_en.js"}

VOID = {"br", "img", "hr", "input", "meta", "link", "wbr", "col", "source"}
TAG = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>'\"]|'[^']*'|\"[^\"]*\")*)>")
BADGE = re.compile(r"<span class='rl r([123])'>(R[123](?:[–-]R[123])?)</span>")
PLAIN = re.compile(r"\((R[123](?:[–-]R[123])?)(?:,[^)]{0,30})?\)")


# ---------------------------------------------------------------- Laden/Speichern
def load(path):
    s = path.read_text(encoding="utf-8")
    i, j = s.index("{"), s.rindex("}")
    return s[:i], json.loads(s[i:j + 1]), s[j + 1:]


def save(path, head, data, tail):
    path.write_text(head + json.dumps(data, ensure_ascii=False, indent=1) + tail, encoding="utf-8")


def iter_lzs(data):
    chs = data["chapters"]
    chs = chs if isinstance(chs, list) else [dict(v, num=k) for k, v in chs.items()]
    for c in chs:
        lzs = c.get("lzs") or []
        if isinstance(lzs, dict):
            for k, e in lzs.items():
                yield k, e
        else:
            for e in lzs:
                yield e["lz"], e


# ---------------------------------------------------------------- Mini-HTML-Baum mit Offsets
class Node:
    __slots__ = ("tag", "attrs", "start", "istart", "iend", "end", "parent", "kids")

    def __init__(self, tag, attrs, start, istart, parent):
        self.tag, self.attrs, self.start, self.istart = tag, attrs, start, istart
        self.iend = self.end = None
        self.parent, self.kids = parent, []

    def cls(self):
        m = re.search(r"class='([^']*)'", self.attrs)
        return m.group(1).split() if m else []

    def datar(self):
        m = re.search(r"data-r='([^']*)'", self.attrs)
        return set(m.group(1).split()) if m else None


def parse(html):
    root = Node("#root", "", 0, 0, None)
    root.iend = root.end = len(html)
    cur = root
    for m in TAG.finditer(html):
        close, tag, attrs = m.group(1), m.group(2).lower(), m.group(3)
        if not close:
            n = Node(tag, attrs, m.start(), m.end(), cur)
            cur.kids.append(n)
            if tag in VOID or attrs.rstrip().endswith("/"):
                n.iend = n.end = m.end()
            else:
                cur = n
        else:
            x = cur
            while x is not root and x.tag != tag:
                x = x.parent
            if x is root:
                continue  # verwaistes End-Tag ignorieren
            while cur is not x:  # nicht geschlossene Kinder implizit schließen
                cur.iend = cur.end = m.start()
                cur = cur.parent
            x.iend, x.end = m.start(), m.end()
            cur = x.parent
    return root


def deepest(root, pos):
    n = root
    while True:
        k = next((k for k in n.kids if k.start <= pos < k.end), None)
        if not k:
            return n
        n = k


def ancestors(n):
    while n is not None:
        yield n
        n = n.parent


def text(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html)).strip()


def levels(label):
    nums = [int(x) for x in re.findall(r"R([123])", label)]
    return set(str(i) for i in range(min(nums), max(nums) + 1))


# ---------------------------------------------------------------- Regeln
def only_punct(s):
    return re.fullmatch(r"[\s.,;:!?)]*", text(s)) is not None


def badge_at_end(html, el, mend):
    return only_punct(html[mend:el.iend])


def badge_after_lead_strong(html, el, mstart):
    before = html[el.istart:mstart]
    return re.fullmatch(r"\s*<strong>[^<]*</strong>\s*", before) is not None


def badge_is_label(html, el, mstart, mend):
    """Plakette schließt die einleitende Aussage ab: danach folgt „–“ oder „:“, davor kein Satzende."""
    after = html[mend:mend + 12]
    before = text(html[el.istart:mstart])
    return re.match(r"\s*(–|:|-\s)", after) is not None and not re.search(r"[.!?]\s", before)


def section_for_h4(html, h4, with_box=False):
    """h4 + nachfolgende Geschwister bis zur nächsten Überschrift. Kästen/Details beenden den Abschnitt."""
    sibs = h4.parent.kids
    i = sibs.index(h4)
    last, stopped_by = h4, None
    for k in sibs[i + 1:]:
        if k.tag in ("h2", "h3", "h4"):
            break
        if k.tag == "div" and "refbox" in k.cls() and with_box:
            last = k
            continue
        if k.tag == "details" or (k.tag == "div" and ("refbox" in k.cls() or "glance" in k.cls())):
            stopped_by = k
            break
        last = k
    return h4.start, last.end, stopped_by


def decide(html, root, mstart, mend, kind, label):
    """Liefert (aktion, knoten/bereich, hinweis) oder (None, None, grund)."""
    n = deepest(root, mstart)
    chain = list(ancestors(n))
    # schon markiert? Das nächste markierte Element muss die Stufe der Plakette abdecken.
    lv = levels(label)
    for a in chain:
        if a.datar() is not None:
            if lv <= a.datar():
                return "done", a, None
            break
    if kind == "badge":
        for a in chain:
            if a.tag == "h4":
                return "section", a, None
        for a in chain:
            if a.tag in ("li", "p"):
                if a.tag == "p" and re.match(r"\s*<em>(Worum es geht|What it(?:'s| is) about)", html[a.istart:mstart]):
                    return "lzlevel", a, "Einleitung „Worum es geht“ – gilt für das ganze LZ"
                other = [b for b in BADGE.finditer(html, a.istart, a.iend)]
                same = len({b.group(1) for b in other}) == 1
                if badge_at_end(html, a, mend) and same:
                    return "attr", a, None
                if badge_after_lead_strong(html, a, mstart) and len(other) == 1:
                    return "attr", a, None
                if badge_after_lead_strong(html, a, mstart) and same and badge_at_end(html, a, other[-1].end()):
                    return "attr", a, None
                if len(other) == 1 and badge_is_label(html, a, mstart, mend):
                    return "attr", a, None
                return None, a, "Plakette mitten in " + a.tag
        return None, n, "kein passendes Element"
    # Klammertext (RN)
    for a in chain:
        if a.tag == "summary" and a.parent.tag == "details":
            return "attr", a.parent, None
        if a.tag == "h5":
            card = next((x for x in ancestors(a) if "gl-card" in x.cls()), None)
            if card:
                return "attr", card, None
        if a.tag == "b":
            box = next((x for x in ancestors(a) if "gl-box" in x.cls()), None)
            if box:
                return "attr", box, None
        if "gl-row" in a.cls() or "gl-tile" in a.cls():
            if only_punct(html[mend:a.iend]):
                return "attr", a, None
            return None, a, "Klammertext mitten in Zeile/Kachel"
        if a.tag in ("li", "p"):
            if only_punct(html[mend:a.iend]):
                return "attr", a, None
            return None, a, "Klammertext mitten in " + a.tag
    return None, n, "kein passendes Element"


def nested_conflicts(html, start, end, lv):
    """Erwähnungen anderer Stufen innerhalb eines markierten Bereichs."""
    seg = text(html[start:end])
    found = set(re.findall(r"\bR([123])\b", seg)) - lv
    return sorted(found)


# ---------------------------------------------------------------- Von Hand entschiedene Fälle
# Gelten für DE und EN; die Muster decken beide Sprachen ab.

# Abschnitte, deren nachfolgender Kasten (Prüfungsfalle/Merkhilfe) zum Abschnitt gehört
SECTION_WITH_BOX = {("04-08", "2")}

# Geprüfte Hinweise, die so bleiben (LZ, Stufe des Abschnitts, Art)
ACCEPTED = {
    ("03-04", "3", "box"),       # Prüfungsfalle nach SOLID betrifft Kapselung/DIP (R1) – bleibt sichtbar
    ("04-02", "3", "box"),       # Prüfungsfalle zu Zielgruppen gilt fürs ganze LZ
    ("04-03", "3", "box"),       # Prüfungsfalle erklärt die R2/R3-Grenze – bleibt sichtbar
    ("03-06", "1", "nested"),    # DI-Halbsatz ist einzeln als R3 eingefasst
    ("04-03", "2", "nested"),    # Text erwähnt R3 nur zur Einordnung
    ("04-05", "1", "nested"),    # „Weitere Sichten“ ist einzeln als R3 markiert
}

# Element (li/p), das die Regex enthält, bekommt data-r
MANUAL_ATTR = [
    ("02-02", "p", r"(Du sollst beschreiben können|You should be able to describe)", "2"),  # Satz R2, Beispiel gehört dazu
    ("02-04", "li", r"Goodhart", "2"),                                                     # Aussage R2, Goodhart-Nachsatz R3
]

# Halbsatz einfassen: <span class='rseg' data-r='N'>…</span>
MANUAL_WRAP = [
    ("02-04", r"– (beschrieben als|described as) <strong>Goodhart’s (Law|law)</strong> <span class='rl r3'>R3</span>", "3"),
    ("03-06", r"(etwa durch Dependency Injection|e\.g\. through dependency injection) <span class='rl r3'>R3</span>", "3"),
]

# Aufzählungen „a R1 · b R2 · c R3“ in einem li: jedes Glied einzeln einfassen
MANUAL_SEGMENTS = [
    ("02-02", r"<li><strong>Technolog"),
    ("02-02", r"<li><strong>Organi"),
]


def wrap(html, s, e, lv):
    return html[:s] + "<span class='rseg' data-r='" + lv + "'>" + html[s:e] + "</span>" + html[e:]


def manual(lz, html):
    for mlz, tag, rx, lv in MANUAL_ATTR:
        if mlz != lz:
            continue
        root = parse(html)
        els = [a for m in re.finditer(rx, html) for a in ancestors(deepest(root, m.start())) if a.tag == tag]
        if not els:
            raise SystemExit(f"Manuelle Regel greift nicht: {lz} {rx}")
        el = els[0]
        if el.datar() is None:
            p = el.start + 1 + len(tag)
            html = html[:p] + " data-r='" + lv + "'" + html[p:]
    for mlz, rx, lv in MANUAL_WRAP:
        if mlz != lz:
            continue
        m = re.search(rx, html)
        if not m:
            raise SystemExit(f"Manuelle Regel greift nicht: {lz} {rx}")
        if not html[:m.start()].endswith("data-r='" + lv + "'>"):
            html = wrap(html, m.start(), m.end(), lv)
    for mlz, rx in MANUAL_SEGMENTS:
        if mlz != lz:
            continue
        m = re.search(rx, html)
        if not m:
            raise SystemExit(f"Manuelle Regel greift nicht: {lz} {rx}")
        root = parse(html)
        li = next(a for a in ancestors(deepest(root, m.start())) if a.tag == "li")
        inner = html[li.istart:li.iend]
        if "rseg" in inner:
            continue
        lab = re.match(r"<strong>[^<]*</strong>\s*", inner)
        head, rest = inner[:lab.end()], inner[lab.end():]
        trail = re.search(r"[.\s]*$", rest).group(0)
        rest = rest[:len(rest) - len(trail)] if trail else rest
        out = []
        for k, seg in enumerate(rest.split(" · ")):
            bs = list(BADGE.finditer(seg))
            sep = " · " if k else ""   # der Trenner gehört zum folgenden Glied, damit beim Ausblenden kein „·“ übrig bleibt
            if not bs:
                out.append(sep + seg)
                continue
            if len(bs) > 1:   # Nachsatz mit eigener Stufe, z. B. „…, insbesondere Conways Gesetz R2“
                sub = bs[0].end()
                seg = wrap(seg, sub, len(seg), " ".join(sorted(levels(bs[-1].group(2)))))
            out.append(wrap(sep + seg, 0, len(sep + seg), " ".join(sorted(levels(bs[0].group(2))))))
        html = html[:li.istart] + head + "".join(out) + trail + html[li.iend:]
    return html


# ---------------------------------------------------------------- Ein Body bearbeiten
def process(lz, lzr, html):
    html = manual(lz, html)
    root = parse(html)
    inserts = []      # (pos, prio, text)
    seen = set()      # (start,end) schon behandelter Bereiche
    review, auto = [], []
    ranges = []       # (start, end, stufen) in diesem Lauf markierter Bereiche

    hits = [(m.start(), m.end(), "badge", m.group(2)) for m in BADGE.finditer(html)]
    for m in PLAIN.finditer(html):
        if not any(a <= m.start() < b for a, b, _, _ in hits):
            hits.append((m.start(), m.end(), "plain", m.group(1)))
    hits.sort()

    for ms, me, kind, label in hits:
        lv = levels(label)
        if any(a <= ms < b and lv == l for a, b, l in ranges):
            continue  # liegt in einem gerade markierten Bereich derselben Stufe
        act, node, note = decide(html, root, ms, me, kind, label)
        ctx = text(html[max(0, ms - 140):ms])[-110:] + " ⟦" + label + "⟧ " + text(html[me:me + 60])[:50]
        if act == "done":
            continue
        if act == "lzlevel":
            continue  # Plakette der LZ-Einleitung: gilt für das ganze LZ
        if act is None:
            review.append({"lz": lz, "lzr": lzr, "label": label, "why": note, "ctx": ctx})
            continue
        if act == "section":
            val = " ".join(sorted(lv))
            s, e, stop = section_for_h4(html, node, (lz, val) in SECTION_WITH_BOX)
            key = (s, e)
            if key in seen:
                continue
            seen.add(key)
            ranges.append((s, e, lv))
            inserts.append((s, 0, "<section class='rsec' data-r='" + val + "'>"))
            inserts.append((e, 1, "</section>"))
            entry = {"lz": lz, "label": label, "what": "Abschnitt „" + text(html[node.istart:node.iend]) + "“", "ctx": ctx}
            auto.append(entry)
            conf = nested_conflicts(html, s, e, lv)
            if conf and (lz, val, "nested") not in ACCEPTED:
                review.append({"lz": lz, "lzr": lzr, "label": label, "why": "Abschnitt enthält Hinweis auf " + ", ".join("R" + c for c in conf), "ctx": "Abschnitt „" + text(html[node.istart:node.iend]) + "“"})
            if stop is not None and "1" not in lv and stop.tag != "details" and (lz, val, "box") not in ACCEPTED:
                review.append({"lz": lz, "lzr": lzr, "label": label, "why": "Abschnitt endet vor einem Kasten/Details – gehört der Kasten dazu?", "ctx": "Abschnitt „" + text(html[node.istart:node.iend]) + "“ → danach: " + text(html[stop.istart:stop.iend])[:90]})
            continue
        # attr
        key = (node.start, node.end)
        if key in seen:
            continue
        seen.add(key)
        ranges.append((node.start, node.end, lv))
        val = " ".join(sorted(lv))
        tagend = node.start + 1 + len(node.tag)
        inserts.append((tagend, 0, " data-r='" + val + "'"))
        auto.append({"lz": lz, "label": label, "what": node.tag + ("." + ".".join(node.cls()) if node.cls() else ""), "ctx": ctx})
        conf = nested_conflicts(html, node.istart, node.iend, lv)
        if conf and node.tag != "details":
            review.append({"lz": lz, "lzr": lzr, "label": label, "why": "markiertes Element erwähnt auch " + ", ".join("R" + c for c in conf), "ctx": text(html[node.istart:node.iend])[:160]})
        elif conf:
            review.append({"lz": lz, "lzr": lzr, "label": label, "why": "Vertiefung erwähnt auch " + ", ".join("R" + c for c in conf), "ctx": text(html[node.istart:node.iend])[:160]})

    for pos, prio, t in sorted(inserts, key=lambda x: (x[0], -x[1]), reverse=True):  # gleiche Stelle: erst schließen, dann öffnen
        html = html[:pos] + t + html[pos:]
    return html, auto, review


# ---------------------------------------------------------------- Hauptprogramm
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="Änderungen in die Dateien schreiben")
    ap.add_argument("--report", help="Prüfliste als Markdown schreiben")
    ap.add_argument("--check", action="store_true", help="Exit-Code 1, wenn noch etwas offen ist")
    args = ap.parse_args()

    # Stufe je LZ aus dem deutschen Lernstoff
    _, de, _ = load(FILES["de"])
    lzr = {k: e.get("r", "") for k, e in iter_lzs(de)}

    report = {}
    total_open = 0
    for lang, path in FILES.items():
        head, data, tail = load(path)
        autos, reviews = [], []
        for k, e in iter_lzs(data):
            new, auto, review = process(k, lzr.get(k, ""), e["body"])
            e["body"] = new
            autos += auto
            reviews += review
        report[lang] = (autos, reviews)
        total_open += len(reviews)
        print(f"[{lang}] automatisch markiert: {len(autos)} · offen für Prüfung: {len(reviews)}")
        if args.write:
            save(path, head, data, tail)

    if args.report:
        out = ["# Prüfliste R-Filter im Lernstoff", "",
               "Automatisch markierte Stellen und offene Fälle, die eine Entscheidung brauchen.",
               "Erzeugt von `tools/tag_relevance.py`.", ""]
        for lang, (autos, reviews) in report.items():
            out += [f"## {lang.upper()} – offen ({len(reviews)})", ""]
            for i, r in enumerate(reviews, 1):
                out.append(f"{i}. **LZ {r['lz']}** (LZ-Stufe {r['lzr'] or '–'}) · `{r['label']}` · {r['why']}  ")
                out.append(f"   …{r['ctx']}")
            out += ["", f"## {lang.upper()} – automatisch markiert ({len(autos)})", ""]
            for a in autos:
                out.append(f"- LZ {a['lz']} · `{a['label']}` → {a['what']}")
            out.append("")
        Path(args.report).write_text("\n".join(out), encoding="utf-8")
        print("Prüfliste:", args.report)

    if args.check and total_open:
        sys.exit(1)


if __name__ == "__main__":
    main()
