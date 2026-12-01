# Chuva do NAVUNA → app (v303, 01/12/2026, Valdo: «Enquanto não tiver API exportamos o Excel»).
# Uso: python3 chuva_navuna.py precipitação-DD-MM-AAAA_HH-MM.xlsx [desde AAAA-MM-DD] [--compacto]
# Lê o Excel do NAVUNA (Pluviosidade › Exportar: Data da Visita «DD-MM-AAAA | HH:MM», Agência, Mercado, Ponto de Colheita, Precipitação,
# Técnico, Latitude, Longitude, Foto de Evidencia com ligação) e escreve no ecrã o SQL para public.chuva_navuna (correr no conector
# Supabase, execute_sql; depois: select privado.chuva_navuna_ultima();). Só biblioteca padrão (o Mac não tem openpyxl).
# A mesma leitura repetida no Excel (mesmo ponto, data e hora) entra uma só vez.
# --compacto: sem técnico, coordenadas e ligação da fotografia (para importações grandes). Pontos que não casam com pluviometros.codigo_origem ficam de fora.
import sys, re, zipfile, xml.etree.ElementTree as ET
args = [a for a in sys.argv[1:] if not a.startswith('--')]; compacto = '--compacto' in sys.argv
fich, desde = args[0], (args[1] if len(args) > 1 else '0000-00-00')
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', 'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
z = zipfile.ZipFile(fich)
ss = [''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS)] if 'xl/sharedStrings.xml' in z.namelist() else []
links = {}
try:
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/worksheets/_rels/sheet1.xml.rels'))}
    for h in ET.fromstring(z.read('xl/worksheets/sheet1.xml')).iter('{%s}hyperlink' % NS['m']):
        links[h.get('ref')] = rels.get(h.get('{%s}id' % NS['r']))
except KeyError: pass
linhas = []
for row in ET.fromstring(z.read('xl/worksheets/sheet1.xml')).iter('{%s}row' % NS['m']):
    r = {}
    for c in row.findall('m:c', NS):
        v = c.find('m:v', NS); col = re.match(r'[A-Z]+', c.get('r')).group()
        if v is not None: r[col] = ss[int(v.text)] if c.get('t') == 's' else v.text
        if col == 'I' and c.get('r') in links: r['url'] = links[c.get('r')]
    linhas.append(r)
cab, linhas = linhas[0], linhas[1:]
assert cab.get('A', '').startswith('Data') and cab.get('D', '').startswith('Ponto') and cab.get('E', '').startswith('Precip'), 'Colunas inesperadas: ' + str(cab)
q = lambda s: 'null' if s in (None, '') else "'" + str(s).replace("'", "''") + "'"
num = lambda s: 'null' if s in (None, '') else str(float(s))
vals = []
for r in linhas:
    m = re.match(r'(\d\d)-(\d\d)-(\d{4}) \| (\d\d:\d\d)', r.get('A', ''))
    if not m or r.get('E') in (None, ''): continue
    dh = f'{m.group(3)}-{m.group(2)}-{m.group(1)} {m.group(4)}'
    if dh[:10] < desde: continue
    ponto = r.get('D', '').strip()
    if compacto: vals.append(f"({q(dh)},{q(ponto)},{num(r['E'])})")
    else: vals.append(f"({q(dh)},{q(ponto)},{num(r['E'])},{q(r.get('F'))},{num(r.get('G'))},{num(r.get('H'))},{q(r.get('url'))})")
nome = fich.replace('\\', '/').split('/')[-1]
cols = 'dh, ponto, mm' if compacto else 'dh, ponto, mm, tecnico, lat, lon, url'
extra = 'null, null, null, null' if compacto else 'v.tecnico, v.lat::double precision, v.lon::double precision, v.url'
print(f"""insert into public.chuva_navuna (id, lida_em, data, ponto, pluviometro_id, comunidade, zona, mm, tecnico, lat, lon, foto_url, ficheiro)
select distinct on (v.ponto, v.dh) v.ponto || '|' || v.dh, (v.dh::timestamp at time zone 'Africa/Maputo'), v.dh::date, v.ponto, p.id, p.comunidade, p.zona, v.mm::numeric, {extra}, {q(nome)}
from (values {','.join(vals)}) v({cols}) join public.pluviometros p on p.codigo_origem = v.ponto
on conflict (id) do update set mm = excluded.mm, tecnico = coalesce(excluded.tecnico, public.chuva_navuna.tecnico), lat = coalesce(excluded.lat, public.chuva_navuna.lat),
  lon = coalesce(excluded.lon, public.chuva_navuna.lon), foto_url = coalesce(excluded.foto_url, public.chuva_navuna.foto_url), ficheiro = excluded.ficheiro, importado_em = now();""")
print(f'-- {len(vals)} leituras desde {desde} ({nome})', file=sys.stderr)
