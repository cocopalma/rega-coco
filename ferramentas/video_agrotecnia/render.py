# Vídeo animado «Como funciona a app Agrotecnia»: python3 render.py activista|tecnico saida.mp4 [pt]
# Estilo dos vídeos de 01/11/2026: pontos que aparecem um a um, telefone à direita com os toques numerados e a mão.
# Capturas: cap.py → /home/claude/rega-test/video/agro/cap. Só imagens para rever: REVER="2,5" python3 render.py …
import sys, os, json, subprocess, importlib, math
from PIL import Image, ImageDraw, ImageFont
Q, OUT = sys.argv[1], sys.argv[2]; LG = sys.argv[3] if len(sys.argv) > 3 else "pt"
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D)
C = importlib.import_module("cenas_" + LG); CENAS = C.ACT if Q == "activista" else C.TEC
CAP = "/home/claude/rega-test/video/agro/cap/"; CX = json.load(open(CAP + "caixas.json"))
TMP = f"/home/claude/rega-test/video/agro/tmp_{Q}_{LG}"; os.makedirs(TMP, exist_ok=True)
W, H, FPS, FY = 1920, 1080, 30, 1028
IN = "/usr/share/fonts/opentype/inter/Inter-"
fnt = {}
def f(peso, n):
    k = (peso, n)
    if k not in fnt: fnt[k] = ImageFont.truetype(IN + peso + ".otf", n)
    return fnt[k]
BG, VERDE, VERDE_E, CHECK, LARANJA, TINTA, AMAR = (243, 238, 227), (36, 94, 52), (27, 68, 39), (46, 125, 50), (239, 108, 0), (34, 38, 34), (241, 196, 15)
TXT = getattr(C, "TXT", {"rodape": "Projeto de Desenvolvimento da Cadeia de Valor do Coco · Palma", "dir": "Agrotecnia · Como funciona a app", "kicker": "GUIA PRÁTICO · PASSO A PASSO"})
EMO = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf", 109)
def emoji(ch, tam):
    im = Image.new("RGBA", (136, 128), (0, 0, 0, 0)); ImageDraw.Draw(im).text((0, 0), ch, font=EMO, embedded_color=True)
    im = im.crop(im.getbbox()); return im.resize((tam, round(tam * im.height / im.width)), Image.LANCZOS)
MAO = emoji("👆", 62)
ease = lambda x: 0 if x <= 0 else 1 if x >= 1 else 1 - (1 - x) ** 3
# ---------- texto com **negrito** ----------
def tokens(t):
    out, segs = [], t.split("**")
    for i, seg in enumerate(segs):
        for j, p in enumerate(seg.split(" ")):
            if p: out.append((p, i % 2 == 1, bool(j == 0 and i > 0 and out and not seg.startswith(" ") and not segs[i - 1].endswith(" "))))
    return out
def linhas(t, tam, larg, d):
    L, cur, w = [], [], 0
    sp = d.textlength(" ", font=f("Medium", tam))
    for p, b, g in tokens(t):
        pw = d.textlength(p, font=f("Bold" if b else "Medium", tam))
        if cur and not g and w + sp + pw > larg: L.append(cur); cur, w = [], 0
        cur.append((p, b, pw, g)); w += (sp if len(cur) > 1 and not g else 0) + pw
    if cur: L.append(cur)
    return L, sp
def icone(tipo, r=21):
    im = Image.new("RGBA", (r * 2 + 2, r * 2 + 2), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.ellipse([1, 1, r * 2, r * 2], fill=CHECK if tipo == "ok" else LARANJA)
    if tipo == "ok": d.line([(r * .55, r * 1.05), (r * .88, r * 1.38), (r * 1.48, r * .68)], fill="white", width=5, joint="curve")
    else: d.text((r + 1, r + 1), "!", font=f("Black", 28), fill="white", anchor="mm")
    return im
def bala(t, tipo, larg, tam=44):
    d = ImageDraw.Draw(Image.new("RGB", (1, 1))); L, sp = linhas(t, tam, larg - 66, d); lh = round(tam * 1.36)
    im = Image.new("RGBA", (larg, lh * len(L) + 6), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    im.alpha_composite(icone(tipo), (0, round(lh / 2 - 22)))
    for k, ln in enumerate(L):
        x = 66
        for n, (p, b, pw, g) in enumerate(ln):
            if g and n: x -= sp
            dr.text((x, k * lh + lh / 2), p, font=f("Bold" if b else "Medium", tam), fill=TINTA, anchor="lm"); x += pw + sp
    return im
# ---------- telefone ----------
PH, PW = 900, round(780 * 900 / 1688); PX, PY = W - 170 - PW, (FY - PH) // 2; S = PW / 390
shots = {}
def tela(n):
    if n not in shots:
        im = Image.open(CAP + n + ".png").convert("RGB").resize((PW, PH), Image.LANCZOS)
        m = Image.new("L", (PW, PH), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, PW - 1, PH - 1], 36, fill=255)
        shots[n] = (im, m)
    return shots[n]
def moldura(fr):
    d = ImageDraw.Draw(fr); d.rounded_rectangle([PX - 16, PY - 16, PX + PW + 16, PY + PH + 16], 52, fill=(24, 26, 24))
    sh = Image.new("RGBA", (PW + 80, PH + 80), (0, 0, 0, 0))
    return fr
def caixa(shot, mk):
    b = mk if isinstance(mk, list) else (CX.get(shot) or [])[mk]
    if not b: return None
    x, y, w, h = b; x0, y0 = max(PX + x * S, PX + 4), max(PY + y * S, PY + 4); x1, y1 = min(PX + (x + w) * S, PX + PW - 4), min(PY + (y + h) * S, PY + PH - 4)
    if y1 - y0 < 8: return None
    return (x0 - 5, y0 - 5, x1 + 5, y1 + 5)
def marca(fr, bx, num, a):
    if a <= 0: return
    e = ease(a); x0, y0, x1, y1 = bx; esc = 1 + 0.18 * (1 - e); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    x0, x1 = cx - (cx - x0) * esc, cx + (x1 - cx) * esc; y0, y1 = cy - (cy - y0) * esc, cy + (y1 - cy) * esc
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov); al = round(255 * e)
    d.rounded_rectangle([x0 - 6, y0 - 6, x1 + 6, y1 + 6], 18, outline=LARANJA + (round(70 * e),), width=10)
    d.rounded_rectangle([x0, y0, x1, y1], 13, outline=LARANJA + (al,), width=5)
    r = 21; bxc, byc = x0, (y0 + y1) / 2
    d.ellipse([bxc - r, byc - r, bxc + r, byc + r], fill=LARANJA + (al,), outline=(255, 255, 255, al), width=3)
    d.text((bxc, byc + 1), str(num), font=f("Bold", 24), fill=(255, 255, 255, al), anchor="mm")
    fr.alpha_composite(ov)
    m = MAO.copy(); m.putalpha(m.getchannel("A").point(lambda v: round(v * e)))
    hx = x1 - 18 + 30 * (1 - e); hy = (y0 + y1) / 2 + 2 + 30 * (1 - e)
    fr.alpha_composite(m, (round(hx - m.width * 0.35), round(hy)))
# ---------- fundo, rodapé ----------
def base(verde=False):
    fr = Image.new("RGBA", (W, H), (46, 107, 52, 255) if verde else BG + (255,)); d = ImageDraw.Draw(fr)
    d.rectangle([0, FY, W, H], fill=VERDE_E)
    d.text((40, FY + 26), TXT["rodape"], font=f("SemiBold", 22), fill=(225, 235, 225), anchor="lm")
    d.text((W - 40, FY + 26), TXT["dir"], font=f("SemiBold", 22), fill=(225, 235, 225), anchor="rm")
    return fr
def capa(c, t, durc):
    fr = base(True); d = ImageDraw.Draw(fr)
    a = ease(t / 0.7)
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0)); dl = ImageDraw.Draw(lay)
    dl.text((120, 300), TXT["kicker"], font=f("Bold", 30), fill=AMAR)
    y = 360
    for ln in c["tit"].split("\n"): dl.text((120, y), ln, font=f("Black", 112), fill="white"); y += 128
    dl.text((120, y + 40), c["sub"], font=f("Medium", 42), fill=(214, 232, 214))
    lay.putalpha(lay.getchannel("A").point(lambda v: round(v * a)))
    fr.alpha_composite(lay, (0, round(40 * (1 - a))))
    b = ease((t - 0.3) / 0.7); R = round(230 * (0.85 + 0.15 * b))
    if b > 0:
        cx, cy = 1450, 500; ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); do = ImageDraw.Draw(ov)
        do.ellipse([cx - R, cy - R, cx + R, cy + R], fill=BG + (round(255 * b),)); fr.alpha_composite(ov)
        ic = Image.open("/home/claude/rega-coco/icon-512.png").convert("RGBA").resize((round(R * 1.3), round(R * 1.3)), Image.LANCZOS)
        m = Image.new("L", ic.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, ic.width - 1, ic.height - 1], round(ic.width * .22), fill=round(255 * b))
        fr.paste(ic, (cx - ic.width // 2, cy - ic.height // 2), m)
    return fr
# ---------- tempos ----------
def plano(c):
    if c.get("capa"): return {"dur": 4.5}
    ts, t = [], 1.0
    for p in c["pts"]:
        n = len(p[0].replace("**", "")); dd = min(5.2, max(2.8, 1.5 + 0.055 * n)); ts.append(t); t += dd
    return {"ts": ts, "dur": t + 1.2}
VOZ = os.environ.get("VOZ")
if VOZ:   # TEMPOS = ficheiro json: [[início da cena, [início de cada ponto…]], …] em segundos do áudio
    TT = json.load(open(os.environ["TEMPOS"])); tot = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", VOZ], capture_output=True, text=True).stdout)
    PL = []
    for i, c in enumerate(CENAS):
        ini = TT[i][0]; fim = TT[i + 1][0] if i + 1 < len(CENAS) else tot + 1.5
        PL.append({"dur": round((fim - ini) * FPS) / FPS} if c.get("capa") else {"ts": [x - ini for x in TT[i][1]], "dur": round((fim - ini) * FPS) / FPS})
else: PL = [plano(c) for c in CENAS]
TOTAL = sum(p["dur"] for p in PL)
def cena_frame(i, c, P, t):
    if c.get("capa"): return capa(c, t, P["dur"])
    fr = base(); d = ImageDraw.Draw(fr); fim = c.get("fim")
    larg = (W - 240) if fim else PX - 110 - 90
    tag = c["tag"].upper(); tw = d.textlength(tag, font=f("Bold", 26))
    d.rounded_rectangle([110, 104, 110 + tw + 40, 148], 22, fill=VERDE); d.text((130, 126), tag, font=f("Bold", 26), fill="white", anchor="lm")
    y = 172
    for ln in linhas(c["tit"], 76, larg, d)[0]:
        d.text((110, y), "".join((" " if n and not g else "") + p for n, (p, _, _, g) in enumerate(ln)), font=f("ExtraBold", 76), fill=VERDE); y += 92
    y += 34
    ts = P["ts"]; vis = [k for k, x in enumerate(ts) if t >= x]
    # telefone
    if not fim:
        cur = c["pts"][vis[-1]][1] if vis else c["pts"][0][1]
        prev = None
        if vis:
            k = vis[-1]; ant = c["pts"][vis[-2]][1] if len(vis) > 1 else c["pts"][0][1]
            if ant != cur and t - ts[k] < 0.4: prev = (ant, (t - ts[k]) / 0.4)
        moldura(fr)
        im, m = tela(cur)
        if prev:
            im0, _ = tela(prev[0]); im = Image.blend(im0, im, ease(prev[1]))
        fr.paste(im, (PX, PY), m)
        n = 0
        for k, p in enumerate(c["pts"]):
            for mk in p[2]:
                n += 1
                if k in vis and p[1] == cur:
                    bx = caixa(cur, mk)
                    if bx: marca(fr, bx, n, (t - ts[k]) / 0.45)
    for k, p in enumerate(c["pts"]):
        b = BALAS[(i, k)]
        if k in vis:
            a = ease((t - ts[k]) / 0.45); lay = b.copy(); lay.putalpha(lay.getchannel("A").point(lambda v: round(v * a)))
            fr.alpha_composite(lay, (110 + round(36 * (1 - a)), y))
        y += b.height + (30 if not fim else 40)
    return fr
BALAS = {}
for i, c in enumerate(CENAS):
    if c.get("capa"): continue
    larg = (W - 240) if c.get("fim") else PX - 110 - 90
    for k, p in enumerate(c["pts"]): BALAS[(i, k)] = bala(p[0], p[3], larg, 50 if c.get("fim") else 44)
if os.environ.get("REVER"):
    for i in map(int, os.environ["REVER"].split(",")):
        P = PL[i]; cena_frame(i, CENAS[i], P, P["dur"] - 0.5).convert("RGB").save(f"{TMP}/rev_{i}.jpg", quality=88); print("rev", i)
    sys.exit()
lst, t0 = [], 0.0
for i, c in enumerate(CENAS):
    P = PL[i]; nf = round(P["dur"] * FPS); mp4 = f"{TMP}/s{i:02d}.mp4"; tmp = f"{TMP}/s{i:02d}.tmp.mp4"
    pr = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", str(FPS), tmp], stdin=subprocess.PIPE)
    fundo = base(c.get("capa", False)); cache = None; ultimo_anim = -1
    marcos = [] if c.get("capa") else P["ts"]
    for j in range(nf):
        t = j / FPS
        anim = (c.get("capa") and t < 1.1) or any(0 <= t - x < 0.5 for x in marcos) or t < 0.05
        if anim or cache is None: cache = cena_frame(i, c, P, t)
        fr = cache
        a = min(1, t / 0.3, (P["dur"] - t) / 0.3) if i else min(1, (P["dur"] - t) / 0.3)
        if a < 1: fr = Image.blend(fundo, fr, max(0, ease(a)))
        else: fr = fr.copy()
        ImageDraw.Draw(fr).rectangle([0, FY, round(W * (t0 + t) / TOTAL), FY + 5], fill=LARANJA)
        pr.stdin.write(fr.convert("RGB").tobytes())
    pr.stdin.close(); pr.wait(); assert pr.returncode == 0; os.rename(tmp, mp4); lst.append(f"file '{mp4}'"); t0 += P["dur"]; print("cena", i, round(P["dur"], 1), "s", flush=True)
open(TMP + "/l.txt", "w").write("\n".join(lst))
mudo = TMP + "/mudo.mp4"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", TMP + "/l.txt", "-c", "copy", "-movflags", "+faststart", mudo if VOZ else OUT], check=True)
if VOZ: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mudo, "-i", VOZ, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", OUT], check=True)
print("feito", OUT, round(TOTAL, 1), "s")
