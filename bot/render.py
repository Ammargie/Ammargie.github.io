# -*- coding: utf-8 -*-
"""يرسم محادثة المستخدم مع البوت كصورة شات تيليجرام (للمالك)."""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(HERE, "fonts")

W = 900
PAD = 18
MAXW = int(W * 0.74)

BG = (14, 22, 33)
HDR = (23, 33, 43)
ME = (43, 82, 120)
BOT = (24, 37, 51)
TXT = (240, 244, 248)
DIM = (150, 165, 180)
WARN = (255, 96, 96)


def _font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    path = os.path.join(FONT_DIR, name)
    if not os.path.exists(path):
        path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


F = _font(28)
FS = _font(22)
FB = _font(30, True)


def _wrap(draw, text, font, maxw):
    lines = []
    for para in (text or "").split("\n"):
        words = para.split(" ")
        cur = ""
        for w in words:
            trial = (cur + " " + w).strip()
            if draw.textlength(trial, font=font) <= maxw or not cur:
                cur = trial
            else:
                lines.append(cur)
                cur = w
        lines.append(cur)
    return lines or [""]


def render(entries, name, username="", note=""):
    """entries: [{"who":"user|bot","text":str,"t":str}]"""
    tmp = ImageDraw.Draw(Image.new("RGB", (W, 10)))
    blocks = []
    for e in entries:
        who = e.get("who", "user")
        font = F
        body = e.get("text") or ""
        warn = any(k in body for k in ("مش قادر", "الصوت قطع", "مش فاهم", "حصل خطأ"))
        lines = _wrap(tmp, body, font, MAXW - 2 * PAD)
        tw = max([tmp.textlength(l, font=font) for l in lines] + [60])
        bw = int(min(MAXW, tw + 2 * PAD))
        bh = len(lines) * 38 + 26
        blocks.append((who, lines, bw, bh, e.get("t", ""), warn))

    h = 96 + sum(b[3] + 14 for b in blocks) + (70 if note else 40)
    h = max(h, 220)
    im = Image.new("RGB", (W, h), BG)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 76], fill=HDR)
    title = name + ("  @" + username if username else "")
    d.text((W - 20, 18), title, font=FB, fill=TXT, anchor="ra")
    d.text((W - 20, 52), "محادثة مع البوت", font=FS, fill=DIM, anchor="ra")

    y = 92
    for who, lines, bw, bh, t, warn in blocks:
        if who == "user":
            x0 = W - 24 - bw
        else:
            x0 = 24
        color = ME if who == "user" else BOT
        d.rounded_rectangle([x0, y, x0 + bw, y + bh], radius=16, fill=color)
        ty = y + 12
        for l in lines:
            d.text((x0 + PAD, ty), l, font=F, fill=TXT)
            ty += 38
        if t:
            d.text((x0 + bw - 12, y + bh - 22), t, font=FS, fill=DIM, anchor="ra")
        if warn:
            d.ellipse([x0 - 12, y + 6, x0 - 2, y + 16], fill=WARN)
        y += bh + 14

    if note:
        d.text((W - 24, h - 34), note, font=FS, fill=WARN, anchor="ra")
    return im
