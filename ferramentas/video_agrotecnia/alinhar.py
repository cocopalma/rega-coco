# python3 alinhar.py texto.txt voz.mp3 mapa.json saida_tempos.json
# Alinha as frases do texto às pausas do áudio (sem reconhecimento de voz): programação dinâmica
# que escolhe, para cada fim de frase, uma pausa, de modo a que a duração de cada frase fique perto
# da esperada pelo nº de letras. mapa.json = por cena, o índice da frase (pode ser fraccionário) em que aparece cada ponto.
import sys, re, json, subprocess
txt, voz, mapa, saida = sys.argv[1:5]
ps = [p for p in open(txt).read().split('\n\n') if p.strip()]
fr = []; par = []
for i, p in enumerate(ps):
    ss = [x for x in re.split(r'(?<=[.?!])\s+', p.strip()) if x]
    par.append((len(fr), len(ss))); fr += ss
o = subprocess.run(["ffmpeg", "-hide_banner", "-i", voz, "-af", "silencedetect=noise=-35dB:d=0.22", "-f", "null", "-"], capture_output=True, text=True).stderr
ini = [float(x) for x in re.findall(r"silence_start: ([0-9.]+)", o)]; fim = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", o)]
tot = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", voz], capture_output=True, text=True).stdout)
sil = list(zip(ini, fim[:len(ini)]))
T0 = sil[0][1] if sil and sil[0][0] < 0.05 else 0.0
if sil and sil[0][0] < 0.05: sil = sil[1:]
T1 = sil[-1][0] if sil and sil[-1][1] > tot - 0.05 else tot
if sil and sil[-1][1] > tot - 0.05: sil = sil[:-1]
w = [len(x) + 4 for x in fr]; S = len(fr); J = len(sil)
r = (T1 - T0 - 0.35 * (S - 1)) / sum(w)
INF = 1e18
def custo(a, b, k):  # frase k de a a b
    d = b - a; e = w[k] * r
    return (d - e) ** 2 / max(e, 0.5)
# D[k][j] = custo mínimo com a frase k a terminar na pausa j
D = [[INF] * J for _ in range(S)]; P = [[-1] * J for _ in range(S)]
for j in range(J): D[0][j] = custo(T0, sil[j][0], 0)
for k in range(1, S - 1):
    for j in range(k, J):
        best, arg = INF, -1
        for i in range(k - 1, j):
            if D[k - 1][i] < INF:
                c = D[k - 1][i] + custo(sil[i][1], sil[j][0], k)
                if c < best: best, arg = c, i
        D[k][j], P[k][j] = best, arg
best, arg = INF, -1
for i in range(S - 2, J):
    c = D[S - 2][i] + custo(sil[i][1], T1, S - 1)
    if c < best: best, arg = c, i
fins = [arg]
for k in range(S - 2, 0, -1): fins.append(P[k][fins[-1]])
fins = fins[::-1]
st = [T0] + [sil[j][1] for j in fins]; en = [sil[j][0] for j in fins] + [T1]
for k in range(S): print(f"{st[k]:7.2f}-{en[k]:7.2f} {en[k]-st[k]:5.2f}/{w[k]*r:5.2f}  {fr[k][:60]}")
M = json.load(open(mapa)); TT = []
for i, (a, n) in enumerate(par):
    c0 = max(0.0, st[a] - (0.25 if i else st[a]))
    pts = []
    for x in M[i]:
        k = a + int(x); f = x - int(x); pts.append(round(st[k] + f * (en[k] - st[k]), 2))
    TT.append([round(c0, 2), pts])
json.dump(TT, open(saida, "w")); print("cenas", len(TT), "frases", S, "pausas", J)
