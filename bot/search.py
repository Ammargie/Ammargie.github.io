#!/usr/bin/env python3
"""بحث بسيط (BM25) في مقاطع ملفات المستخدم — ستاندرد لايبراري بس."""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS_DIR = os.path.join(HERE, "corpus")
_WORD = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)
_STOP = set("""a an the of in to and or is are was were be been which what all following true correct best
statement regarding concerning one except for with from that this these those as by on at it its
من في على عن إلى الى مع هذا هذه ذلك التي الذي كل بعض غير بين عند لكن أو او ثم قد كان كانت هو هي
ايه إيه يعني اشرح وضح""".split())

_cache = {"docs": None, "df": None, "avg": 0.0}


def _tok(s):
    return [w for w in (x.lower() for x in _WORD.findall(s or "")) if w not in _STOP and len(w) > 1]


def _load():
    if _cache["docs"] is not None:
        return _cache["docs"]
    docs = []
    if os.path.isdir(CORPUS_DIR):
        for name in sorted(os.listdir(CORPUS_DIR)):
            if not name.endswith(".json"):
                continue
            try:
                with open(os.path.join(CORPUS_DIR, name), encoding="utf-8") as f:
                    for d in json.load(f):
                        toks = _tok(d.get("text", ""))
                        if toks:
                            docs.append({"src": d.get("src") or name, "page": d.get("page"),
                                         "text": d.get("text", ""), "tf": _count(toks), "len": len(toks)})
            except (IOError, ValueError):
                continue
    df = {}
    for d in docs:
        for w in d["tf"]:
            df[w] = df.get(w, 0) + 1
    _cache["docs"] = docs
    _cache["df"] = df
    _cache["avg"] = (sum(d["len"] for d in docs) / len(docs)) if docs else 0.0
    return docs


def _count(tokens):
    c = {}
    for t in tokens:
        c[t] = c.get(t, 0) + 1
    return c


def search(query, k=4):
    """أفضل k مقاطع للسؤال (BM25)."""
    docs = _load()
    if not docs:
        return []
    df = _cache["df"]
    avg = _cache["avg"] or 1.0
    N = len(docs)
    q = _tok(query)
    if not q:
        return []
    k1, b = 1.5, 0.75
    scored = []
    for d in docs:
        s = 0.0
        for w in q:
            f = d["tf"].get(w)
            if not f:
                continue
            idf = math.log(1 + (N - df.get(w, 0) + 0.5) / (df.get(w, 0) + 0.5))
            s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d["len"] / avg))
        if d["src"].startswith("micro-309"):
            s *= 0.4          # الملف المجمّع نصه ضعيف — الأولوية للأصول
        if s > 0:
            scored.append((s, d))
    scored.sort(key=lambda x: -x[0])
    picked, per_src, banks = [], {}, 0
    for sc, d in scored:
        if len(picked) >= k:
            break
        is_bank = d["src"].startswith("bank")
        if is_bank and banks >= 1:      # سؤال واحد بس من بنوك الأسئلة
            continue
        if per_src.get(d["src"], 0) >= 2:
            continue
        per_src[d["src"]] = per_src.get(d["src"], 0) + 1
        if is_bank:
            banks += 1
        picked.append((sc, d))
    return [{"src": d["src"], "page": d["page"], "text": d["text"][:1200], "score": round(sc, 2)}
            for sc, d in picked[:k]]


if __name__ == "__main__":
    import sys
    for r in search(" ".join(sys.argv[1:]) or "capsule phagocytosis"):
        print(r["score"], r["src"], r["page"], r["text"][:90])
