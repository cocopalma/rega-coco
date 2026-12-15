#!/usr/bin/env python3
"""Pacote de engajamento -> ficheiros do painel geral (Agrotecnia — painel geral).

Uso: python3 painel_geral_engajamento.py <…_completo.html> <pasta_saida>

Lê o «_completo» que a sessão de engajamento produz (três separadores em iframes:
relatório da semana, painel acumulado e painel de reclamações) e escreve:
  eng_relatorio.json   [{titulo, html, css, gerado}]
  eng_painel.json      [{titulo, html, css, gerado}]
  eng_reclamacoes.json [{id, …, caso}] uma linha por reclamação (caso = registo completo, em JSON)
  eng_rec_meta.json    [{titulo, sub, hoje}] cabeçalho do painel de reclamações
  rec_app.css, rec_app.js  o painel de reclamações original (Livro, Gráficos, Tarefas, Orientação),
                           adaptado para correr dentro do painel geral, só de leitura
O HTML fica sem scripts nem atributos on…; o CSS fica preso a uma classe própria.
Números de telefone e de conta (9 ou mais algarismos, ou 8 a começar por 8) ficam tapados.
"""
import ast, html, json, re, sys
from datetime import date

TAPA = '•••'

MINI_XLSX = r'''/* Excel (.xlsx) mínimo, sem bibliotecas externas: folhas, datas, larguras e filtro. */
window.__miniXLSX=(function(){
const col=c=>{let s="";c++;while(c){const m=(c-1)%26;s=String.fromCharCode(65+m)+s;c=Math.floor((c-1)/26)}return s};
const utils={
  book_new:()=>({sheets:[]}),
  encode_cell:({r,c})=>col(c)+(r+1),
  encode_range:({s,e})=>col(s.c)+(s.r+1)+":"+col(e.c)+(e.r+1),
  aoa_to_sheet:aoa=>{const ws={"!aoa":aoa};aoa.forEach((row,r)=>(row||[]).forEach((v,c)=>{if(v===""||v==null)return;
    ws[col(c)+(r+1)]=v instanceof Date?{t:"d",v}:typeof v==="number"?{t:"n",v}:typeof v==="boolean"?{t:"b",v}:{t:"s",v:String(v)}}));return ws},
  book_append_sheet:(wb,ws,name)=>{wb.sheets.push({name:String(name).slice(0,31),ws})}
};
const esc=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const serial=d=>(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds())-Date.UTC(1899,11,30))/864e5;
const folha=ws=>{const aoa=ws["!aoa"]||[];let x='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  if(ws["!cols"])x+="<cols>"+ws["!cols"].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+((w.wch||10)+1)+'" customWidth="1"/>').join("")+"</cols>";
  x+="<sheetData>";aoa.forEach((row,r)=>{x+='<row r="'+(r+1)+'">';(row||[]).forEach((_,c)=>{const a=col(c)+(r+1),k=ws[a];if(!k)return;
    if(k.t==="d"){if(isNaN(k.v))return;const z=k.z||"";x+='<c r="'+a+'" s="'+(/h/.test(z)?2:1)+'"><v>'+serial(k.v)+"</v></c>"}
    else if(k.t==="n"){if(!isFinite(k.v))return;x+='<c r="'+a+'"><v>'+k.v+"</v></c>"}
    else if(false)x+='<c r="'+a+'"><v>'+k.v+"</v></c>";
    else if(k.t==="b")x+='<c r="'+a+'" t="b"><v>'+(k.v?1:0)+"</v></c>";
    else x+='<c r="'+a+'" t="inlineStr"'+(r===0?' s="3"':"")+'><is><t xml:space="preserve">'+esc(k.v)+"</t></is></c>"});x+="</row>"});
  x+="</sheetData>";if(ws["!autofilter"])x+='<autoFilter ref="'+ws["!autofilter"].ref+'"/>';return x+"</worksheet>"};
const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=crcT[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0};
const zip=fs=>{const te=new TextEncoder(),parts=[],cen=[];let off=0;
  const u16=n=>[n&255,(n>>>8)&255],u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
  for(const [nome,txt] of fs){const d=te.encode(txt),nm=te.encode(nome),c=crc(d);
    const h=[0x50,0x4b,3,4,...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(d.length),...u32(d.length),...u16(nm.length),...u16(0)];
    parts.push(new Uint8Array(h),nm,d);
    cen.push([0x50,0x4b,1,2,...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(d.length),...u32(d.length),...u16(nm.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)],nm);
    off+=h.length+nm.length+d.length}
  let cl=0;const cp=[];for(let i=0;i<cen.length;i+=2){const a=new Uint8Array(cen[i]);cp.push(a,cen[i+1]);cl+=a.length+cen[i+1].length}
  const end=new Uint8Array([0x50,0x4b,5,6,0,0,0,0,...u16(fs.length),...u16(fs.length),...u32(cl),...u32(off),0,0]);
  const all=[...parts,...cp,end],n=all.reduce((s,a)=>s+a.length,0),out=new Uint8Array(n);let p=0;for(const a of all){out.set(a,p);p+=a.length}return out};
const write=wb=>{const sh=wb.sheets;
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sh.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+"</Types>";
  const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wbx='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sh.map((s,i)=>'<sheet name="'+esc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+"</sheets>"+(sh.some(s=>s.ws["!autofilter"])?"<definedNames>"+sh.map((s,i)=>s.ws["!autofilter"]?'<definedName name="_xlnm._FilterDatabase" localSheetId="'+i+'" hidden="1">\''+esc(s.name).replace(/'/g,"''")+"'!"+s.ws["!autofilter"].ref.replace(/([A-Z]+)(\d+)/g,"$$$1$$$2")+"</definedName>":"").join("")+"</definedNames>":"")+"</workbook>";
  const wbr='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sh.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId'+(sh.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const sty='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>';
  return zip([["[Content_Types].xml",ct],["_rels/.rels",rels],["xl/workbook.xml",wbx],["xl/_rels/workbook.xml.rels",wbr],["xl/styles.xml",sty]].concat(sh.map((s,i)=>["xl/worksheets/sheet"+(i+1)+".xml",folha(s.ws)])))};
return {utils,write};
})();
'''


def tapar(s):
    if not isinstance(s, str):
        return s
    s = re.sub(r'8\?\d{5,}', TAPA, s)
    # 9 ou mais algarismos seguidos (com espaços ou pontos simples), fora de datas e de códigos Pr
    def f(m):
        d = re.sub(r'\D', '', m.group(0))
        if d.startswith(('2025', '2026', '2027')) and len(d) in (8, 12, 14):
            return m.group(0)
        return TAPA
    s = re.sub(r'(?<![\dA-Za-z])\+?\d(?:[ .]?\d){8,}(?!\d)', f, s)
    s = re.sub(r'(?<![\dA-Za-z])8\d{7}(?!\d)', TAPA, s)
    return s


def partes(completo):
    t = open(completo, encoding='utf-8').read()
    out = {}
    for m in re.finditer(r'<section id="(p\d)"[^>]*><iframe srcdoc="(.*?)"', t, re.S):
        out[m.group(1)] = html.unescape(m.group(2))
    return out


def regras(css, S):
    """Prende o CSS à classe S (sem :root/html/body globais)."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    res, i, n = [], 0, len(css)
    while i < n:
        j = css.find('{', i)
        if j < 0:
            break
        sel = css[i:j].strip()
        # fim do bloco, com chavetas aninhadas
        k, prof = j + 1, 1
        while k < n and prof:
            if css[k] == '{':
                prof += 1
            elif css[k] == '}':
                prof -= 1
            k += 1
        corpo = css[j + 1:k - 1]
        i = k
        if sel.startswith('@media'):
            dentro = regras(corpo, S)
            if dentro.strip():
                res.append(sel + '{' + dentro + '}')
            continue
        if sel.startswith('@'):
            continue
        novos = []
        for s in sel.split(','):
            s = s.strip()
            if not s or 'data-theme="dark"' in s:
                continue
            s = s.replace(':root:not([data-theme="light"])', ':root')
            if s in (':root', 'html', 'body'):
                novos.append(S)
            elif s == '*':
                novos.append(S + ' *')
            elif re.match(r'^(:root|html|body)\b', s):
                novos.append(S + ' ' + re.sub(r'^(:root|html|body)\s*', '', s))
            else:
                novos.append(S + ' ' + s)
        if novos and corpo.strip():
            res.append(','.join(novos) + '{' + corpo.strip() + '}')
    return '\n'.join(res)


def separar(doc, S):
    css = '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', doc, re.S))
    corpo = re.search(r'<body[^>]*>(.*)</body>', doc, re.S)
    corpo = corpo.group(1) if corpo else doc
    corpo = re.sub(r'<script.*?</script>', '', corpo, flags=re.S)
    corpo = re.sub(r'<style.*?</style>', '', corpo, flags=re.S)
    corpo = re.sub(r'<(meta|title|link)[^>]*>(?:[^<]*</title>)?', '', corpo)
    corpo = re.sub(r'<!--.*?-->', '', corpo, flags=re.S)
    css = regras(css, S) + '\n' + S + ' header{position:static}'
    titulo = re.search(r'<title>([^<]*)', doc)
    return (titulo.group(1).strip() if titulo else ''), tapar(corpo.strip()), css


def tapar_tudo(v):
    if isinstance(v, str):
        return tapar(v)
    if isinstance(v, list):
        return [tapar_tudo(x) for x in v]
    if isinstance(v, dict):
        return {k: ('' if k in ('telefone', 'numero') else tapar_tudo(x)) for k, x in v.items()}
    return v


def reclamacoes(doc):
    i = doc.index('window.__SNAP=') + len('window.__SNAP=')
    snap, _ = json.JSONDecoder().raw_decode(doc[i:])
    snap = [tapar_tudo(c) for c in snap]
    EST = dict([["nova", "Nova"], ["analise", "Em análise"], ["accao", "Acção pedida"],
                ["resolvida", "Resolvida, por comunicar"], ["fechada", "Fechada"], ["anulada", "Anulada"]])
    CAU = dict([["classificar", "A classificar"], ["conta", "Conta / número"], ["registo", "Registo / termo"],
                ["contagem", "Contagem / valor"], ["pagamento", "Pagamento por executar"], ["outro", "Outro"]])
    VIA = {"acta": "Acta", "chamada": "Chamada", "sms": "SMS"}
    REAC = {"satisfeito": "Satisfeito", "parcial": "Satisfeito em parte", "insatisfeito": "Não satisfeito",
            "sem": "Sem reacção registada"}
    linhas = []
    for c in snap:
        tar = c.get('tarefas') or []
        if isinstance(tar, str):
            try:
                tar = ast.literal_eval(tar)
            except Exception:
                tar = []
        falta = [x for x in tar if not x.get('feita')]
        prox = falta[0] if falta else None
        com = c.get('comunicacao') or {}
        p = c.get('produtor') or {}
        linhas.append({
            'id': c['id'],
            'via': VIA.get(c.get('via'), c.get('via') or ''),
            'entrada': c.get('entrada') or '',
            'produtor': p.get('nome') or '',
            'pr': p.get('pr') or '',
            'comunidade': c.get('comunidade') or '',
            'causa': CAU.get(c.get('causa'), c.get('causa') or ''),
            'tipo': c.get('tipo') or 'Sem tipo',
            'dificuldade': c.get('dificuldade') or 'ambar',
            'estado': c.get('estado') or '',
            'estado_nome': EST.get(c.get('estado'), c.get('estado') or ''),
            'tarefas_por_fazer': len(falta),
            'proxima_tarefa': tapar(((prox.get('resp') or '') + ': ' + (prox.get('texto') or '')) if prox else ''),
            'relato': tapar(c.get('relato') or ''),
            'resultado': tapar(c.get('resultado') or ''),
            'comunicada_em': com.get('data') or '',
            'reaccao': REAC.get(com.get('reaccao'), com.get('reaccao') or ''),
            'fechada_em': c.get('fechadaEm') or '',
            'resolvida_em': c.get('resolvidaEm') or '',
            'valor_mzn': c.get('valor') or 0,
            'caso': json.dumps(c, ensure_ascii=False),
        })
    return linhas


def app_reclamacoes(doc):
    """Código e estilo do painel de reclamações, para correr dentro de um elemento (ROOT)."""
    scripts = re.findall(r'<script[^>]*>(.*?)</script>', doc, re.S)
    app = next(x for x in scripts if 'const ESTADOS=' in x).strip()
    assert app.startswith('(function(){') and app.rstrip().endswith('})();'), 'formato do painel mudou'
    corpo = app[len('(function(){'):app.rstrip().rfind('})();')]
    troca = [
        ('const $=id=>document.getElementById(id);', 'const $=id=>ROOT.querySelector("#"+id);'),
        ('document.getElementById(', 'ROOT.querySelector("#"+'),
        ('document.querySelectorAll(', 'ROOT.querySelectorAll('),
        ('document.querySelector(', 'ROOT.querySelector('),
        ('document.addEventListener(', 'ROOT.addEventListener('),
        ('document.body.appendChild(', 'ROOT.appendChild('),
        ('document.documentElement.style', 'ROOT.style'),
        ('window.claude', 'CL'),
        ('const hoje=()=>', 'const hoje0=()=>'),
    ]
    for a, b in troca:
        corpo = corpo.replace(a, b)
    corpo = re.sub(r'function carregaXLSX\(\)\{.*?document\.head\.appendChild\(sc\)\}\)\}',
                   'function carregaXLSX(){return Promise.resolve(window.__miniXLSX)}', corpo, flags=re.S)
    assert 'cdnjs' not in corpo and 'document.head' not in corpo, 'XLSX por adaptar'
    assert 'document.getElementById' not in corpo
    corpo = corpo.replace('const hoje0=()=>', 'const hoje=()=>HOJE||')
    # indicadores do registo único (aba Gráficos e direcionamento), em shadow DOM, tal como no original
    host = next((x for x in scripts if 'nosso-host' in x and 'attachShadow' in x), '')
    indicadores = ''
    if host:
        i0 = host.index('r.innerHTML=') + len('r.innerHTML=')
        txt, _ = json.JSONDecoder().raw_decode(host[i0:])
        assert '<script' not in txt.lower() and not re.search(r'\son\w+=', txt), 'indicadores com código'
        indicadores = ('(function(){const h=ROOT.querySelector("#nosso-host");if(!h||h.shadowRoot)return;'
                       'const r=h.attachShadow({mode:"open"});r.innerHTML=' + json.dumps(tapar(txt), ensure_ascii=False) + '})();\n')
    # marcação do topo e das vistas, tal como no painel original
    marc = re.search(r'(<div class="wrap">.*?</div>\s*<div class="overlay".*?<div class="tip"[^>]*></div>)', doc, re.S).group(1)
    marc = re.sub(r'<button class="btn pri" id="b-nova"[^>]*>[^<]*</button>', '<button class="btn pri" id="b-nova" type="button" hidden disabled>+ Nova reclamação</button>', marc)
    marc = re.sub(r'(<button class="count" type="button" disabled[^>]*><b>)\d+(</b>)', r'\1<span id="n-registadas">–</span>\2', marc)
    js = ('window.__recApp=function(ROOT,SNAP,DL,HOJE){"use strict";\n'
          'window.__SNAP=SNAP;window.__EDITAVEL=false;window.__POR="";window.__MARC={};window.__btnMarc=function(){};'
          'window.__ORIGC={};window.__ORIG={};\n'
          'const CL={use:async n=>{if(n==="db")return{collection:()=>({onSnapshot:f=>{setTimeout(()=>f({docs:SNAP.map(d=>({id:d.id,exists:true,data:()=>d}))}),0);return()=>{}}}),doc:()=>({get:async()=>({exists:false}),update:async()=>{throw{code:"permission_denied"}}})};'
          'if(n==="user")return{can:async()=>false,id:async()=>null,profiles:async()=>({})};if(n==="downloads")return DL;return null}};\n'
          'ROOT.innerHTML=' + json.dumps(marc, ensure_ascii=False) + ';\n'
          'const nReg=ROOT.querySelector("#n-registadas");if(nReg)nReg.textContent=SNAP.filter(c=>c.estado!=="anulada").length;\n'
          + indicadores + corpo + '\n};\n')
    css = '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', re.sub(r'<script.*?</script>', '', doc, flags=re.S), re.S))
    css = regras(css, '.recp') + '\n.recp .top{position:static}\n.recp{display:block}'
    sub = re.search(r'<div class="brand">\s*<h1>([^<]*)</h1>\s*<p>([^<]*)</p>', doc)
    hoje = re.search(r'const hoje=\(\)=>"(\d{4}-\d\d-\d\d)"', app)
    meta = {'titulo': html.unescape(sub.group(1)), 'sub': html.unescape(sub.group(2)), 'hoje': hoje.group(1) if hoje else ''}
    return js, css, meta


def main(completo, saida):
    P = partes(completo)
    gerado = date.today().isoformat()
    t1, h1, c1 = separar(P['p1'], '.engr')
    t2, h2, c2 = separar(P['p2'], '.engp')
    rec = reclamacoes(P['p3'])
    json.dump([{'titulo': t1, 'gerado': gerado, 'html': h1, 'css': c1}],
              open(saida + '/eng_relatorio.json', 'w'), ensure_ascii=False)
    json.dump([{'titulo': t2, 'gerado': gerado, 'html': h2, 'css': c2}],
              open(saida + '/eng_painel.json', 'w'), ensure_ascii=False)
    json.dump(rec, open(saida + '/eng_reclamacoes.json', 'w'), ensure_ascii=False)
    js, css, meta = app_reclamacoes(P['p3'])
    open(saida + '/rec_app.js', 'w').write(MINI_XLSX + js)
    open(saida + '/rec_app.css', 'w').write(css)
    json.dump([meta], open(saida + '/eng_rec_meta.json', 'w'), ensure_ascii=False)
    print(t1, '|', t2, '|', len(rec), 'reclamações')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
