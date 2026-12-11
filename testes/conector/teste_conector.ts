const B = "http://localhost:8000/functions/v1/dados-rega";
const H = { authorization: "Bearer tok-dalmar", "content-type": "application/json" };
const call = async (name: string, args: any) => (await (await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result;
const tl = (await (await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).json()).result.tools;
console.log("ferramentas:", tl.map((t: any) => t.name).join(","), "tipos:", tl[0].inputSchema.properties.tipo.enum.length);
for (const tipo of ["rondas","cumprimento","meta","tempos","tempos_campos","chegadas","nunca_agua","plantas_vivas","constrangimentos","tuktuks","planos","percursos","limites"]) {
  const r = await call("ler_dados", { tipo, de: "2026-11-12", ate: "2026-11-12" });
  const o = JSON.parse(r.content[0].text);
  console.log(tipo, r.isError ? "ERRO " + r.content[0].text : `total=${o.total} extra=${!!o.extra} 1.ª=${JSON.stringify(o.linhas[0]).slice(0, 230)}`);
}
console.log("filtro meta Macala:", JSON.parse((await call("ler_dados", { tipo: "meta", de: "2026-11-12", comunidade: "macala" })).content[0].text).total);
console.log("filtro limites equipa alafo:", JSON.parse((await call("ler_dados", { tipo: "limites", equipa: "alafo" })).content[0].text).total);
console.log("percursos 2 dias:", (await call("ler_dados", { tipo: "percursos", de: "2026-11-11", ate: "2026-11-12" })).content[0].text);
console.log("cumprimento sem acesso:", (await call("ler_dados", { tipo: "cumprimento", de: "2026-01-01", ate: "2026-01-01" })).content[0].text);
const g = (await call("link_geojson", { tipo: "percursos", dia: "2026-11-12" })).content[0].text; console.log(g.slice(0, 90));
const gl = await (await fetch(g.match(/https?:\S+/)![0])).json(); console.log("geojson percursos:", JSON.stringify(gl).slice(0, 400));
const g2 = (await call("link_geojson", { tipo: "limites" })).content[0].text;
const gl2 = await (await fetch(g2.match(/https?:\S+/)![0])).json(); console.log("geojson limites:", gl2.features.length, JSON.stringify(gl2.features[0].geometry));
const x = (await call("link_excel", { de: "2026-11-12", ate: "2026-11-12" })).content[0].text;
const xr = await fetch(x.match(/https?:\S+/)![0]); const buf = new Uint8Array(await xr.arrayBuffer()); console.log("excel", xr.status, buf.length);
const XLSX = await import("npm:xlsx@0.18.5"); const wb = XLSX.read(buf); console.log(wb.SheetNames.join(" | "));
console.log(JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets["Limites dos campos"])[0]));
console.log(JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets["Percursos GPS (resumo)"])[0]));
// geo token can't be used as excel
const tg = g.match(/t=([^\s]+)/)![1]; console.log("geo token no excel:", (await fetch(B + "/excel?t=" + tg)).status);
const tx = x.match(/t=([^\s]+)/)![1]; console.log("excel token no geo:", (await fetch(B + "/geojson?t=" + tx)).status);
console.log("existente regas ok:", JSON.parse((await call("ler_dados", { tipo: "regas", de: "2026-11-12" })).content[0].text).total);

const f1 = await call("ver_foto", { ref: "rega-fotos/u/ok.jpg" }); console.log("foto permitida:", !f1.isError);
const f2 = await call("ver_foto", { ref: "rega-fotos/u/outra.jpg" }); console.log("foto recusada:", f2.isError, f2.content[0].text);
const lote = Array.from({ length: 21 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
const rl = await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify(lote) }); console.log("lote de 21:", rl.status);
const lote2 = Array.from({ length: 3 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
console.log("lote de 3:", (await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify(lote2) })).status);
const tx2 = x.match(/t=([^\s]+)/)![1]; const mal = tx2.slice(0, -2) + (tx2.endsWith("AA") ? "BB" : "AA");
console.log("assinatura alterada:", (await fetch(B + "/excel?t=" + mal)).status);

// v2.3: tuk-tuks
const tk = JSON.parse((await call("ler_dados", { tipo: "tuktuks", de: "2026-11-16", ate: "2026-11-16" })).content[0].text);
console.log("tuktuks:", tk.total, "viagens", tk.extra.viagens, JSON.stringify(tk.extra.viagens_por_tuk_tuk), "sem registo", tk.extra.chegadas_sem_tuk_tuk_registado, JSON.stringify(tk.linhas[0]));
console.log("tuktuks filtro senga:", JSON.parse((await call("ler_dados", { tipo: "tuktuks", de: "2026-11-16", comunidade: "senga" })).content[0].text).total);
console.log("folha Tuk-tuks:", JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets["Tuk-tuks"]).slice(0, 2)));
const ok = tk.total === 4 && tk.extra.viagens === 2 && tk.extra.viagens_por_tuk_tuk["VGB1"] === 1 && tk.linhas[0].hora === "07:10" && wb.SheetNames.includes("Tuk-tuks");
console.log(ok ? "V2.3 OK" : "V2.3 FALHOU");

// v2.5: Agrotecnia
const cr = JSON.parse((await call("ler_dados", { tipo: "cavaroda", de: "2026-11-30", ate: "2026-11-30" })).content[0].text);
const crc = JSON.parse((await call("ler_dados", { tipo: "cavaroda_campos" })).content[0].text);
const mb = JSON.parse((await call("ler_dados", { tipo: "morbidas", de: "2026-11-30" })).content[0].text);
const ma = JSON.parse((await call("ler_dados", { tipo: "medicoes_area", de: "2026-11-30" })).content[0].text);
const pg = JSON.parse((await call("ler_dados", { tipo: "agro_progresso" })).content[0].text);
const so = JSON.parse((await call("ler_dados", { tipo: "sobrevivencia", de: "2026-11-30" })).content[0].text);
console.log("cavaroda:", JSON.stringify(cr.linhas[0]));
console.log("cavaroda_campos:", JSON.stringify(crc.extra), "morbidas:", JSON.stringify(mb.linhas[0]), "progresso:", JSON.stringify(pg.linhas[0]));
const lst25 = (await (await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).json()).result.tools[0].inputSchema.properties.tipo.enum;
const ok25 = cr.linhas[0].entrada === "07:10" && cr.linhas[0].fotos.entrada === "rega-fotos/u/act-a1-entrada.jpg" && cr.linhas[0].fotos.saida === null && !("activista_id" in cr.linhas[0])
  && crc.extra.com_trabalho === 1 && crc.periodo.de === null && mb.linhas[0].pct_morbidas === 25 && mb.linhas[0].fotos.equipa === "rega-fotos/u/morb-m1-equipa.jpg"
  && ma.total === 1 && ma.extra.por_aprovar_hoje.length === 1 && pg.linhas[0].pct_cavaroda === 8.9 && so.total === 1 && so.extra.feitos_antigos === 52
  && ["cavaroda","cavaroda_campos","sobrevivencia","morbidas","medicoes_area","agro_progresso"].every((t) => lst25.includes(t));
console.log(ok25 ? "V2.5 OK" : "V2.5 FALHOU");

// v2.6: áreas de expansão
const ea = JSON.parse((await call("ler_dados", { tipo: "expansao_areas" })).content[0].text);
const er = JSON.parse((await call("ler_dados", { tipo: "expansao_registos", de: "2026-12-04" })).content[0].text);
console.log("expansao_areas:", JSON.stringify(ea.linhas[0]), "registos:", JSON.stringify(er.linhas), JSON.stringify(er.extra));
const lst26 = (await (await fetch(B + "/mcp", { method: "POST", headers: H, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).json()).result.tools[0].inputSchema.properties.tipo.enum;
const ok26 = ea.periodo.de === null && ea.linhas[0].ultima_avaliacao === "2026-12-04 10:20" && er.total === 2 && er.extra.fora_da_area === 1
  && er.linhas[1].hora === "11:00" && er.linhas[1].dist_m === 120 && er.linhas[1].dentro_da_area === false && er.linhas[0].dentro_da_area === true
  && er.linhas[1].fotos["2"] === "rega-fotos/u/expev-e1-1.jpg" && !("id" in er.linhas[0]) && ["expansao_areas", "expansao_registos"].every((t) => lst26.includes(t));
console.log(ok26 ? "V2.6 OK" : "V2.6 FALHOU");

// v2.7: validação 2027 e ligações
const ca = JSON.parse((await call("ler_dados", { tipo: "candidatos" })).content[0].text);
const va = JSON.parse((await call("ler_dados", { tipo: "validacoes", de: "2026-12-10" })).content[0].text);
const s75 = JSON.parse((await call("ler_dados", { tipo: "sobrevivencia75" })).content[0].text);
const lg = JSON.parse((await call("ler_dados", { tipo: "ligacoes", de: "2026-12-10" })).content[0].text);
console.log(JSON.stringify(ca.extra), JSON.stringify(va.linhas[0]), JSON.stringify(s75.extra), JSON.stringify(lg.linhas[0]));
const ok27 = ca.periodo.de === null && ca.extra.lista_activa === 2 && ca.extra.validados === 1 && ca.extra.condicionais === 1 && ca.extra.validados_sem_4_criterios === 1
  && va.linhas[0].hora === "10:52" && va.linhas[0].fotos["1"] === "rega-fotos/u/cand-g1-0.jpg" && !("registo" in va.linhas[0])
  && s75.extra.querem_plantar === 1 && s75.extra.passaram_a_interessados === 1 && s75.linhas[0].ultima_ligacao === "2026-12-10 09:00"
  && lg.linhas[0].hora === "09:39" && !JSON.stringify([va, s75, lg]).match(/"telefone"/);
console.log(ok27 ? "V2.7 OK" : "V2.7 FALHOU");

// v2.8: limites sobrepostos
const sb = JSON.parse((await call("ler_dados", { tipo: "sobreposicoes" })).content[0].text);
const ok28 = sb.periodo.de === null && sb.extra.campos === 1 && sb.linhas[0].pct === 62.5;
console.log(ok28 ? "V2.8 OK" : "V2.8 FALHOU");
