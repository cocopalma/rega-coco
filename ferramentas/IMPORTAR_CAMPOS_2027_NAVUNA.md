# Campos de 2027 medidos no NAVUNA → Agrotecnia

Regras do Valdo (07/12/2026):
- «O que os técnicos fazem [medir no NAVUNA] já é validação dos aspectos agronómicos»; o «Pendente» do NAVUNA é só a verificação de sobreposição feita pelo IT.
- Produtores medidos que não estavam na lista de interessados: «São produtores validados… os técnicos adicionaram pessoalmente» → entram como candidatos.
- Divisão do trabalho (Valdo, 07/12/2026: «Sim»): a tarefa lê o NAVUNA e carrega os campos; o Valdo exporta o KML quando a tarefa avisa. Não há API do NAVUNA (a VOID cobra para a fazer).
- O NAVUNA é só de leitura. Nunca escrever a senha nem guardar telefones.

## 1. Áreas medidas desde a última carga (Chrome do Valdo, só leitura)
- Página: `https://jfs.void.co.mz/pt/companies/101199e4-de6e-4467-aeaf-0d2c7407db33/campaigns/a50bc101-1353-471c-b276-21b94aa5b263/areas` (Cartografia › Validação de Áreas). Se aparecer o ecrã de entrada: parar e dizer «Sessão do NAVUNA expirada: o Valdo tem de entrar».
- A tabela tem um técnico por linha (coluna «Último Registo»). Abrir cada técnico com «Último Registo» depois da última carga (ver `select max(substring(fonte from 'KML de ([0-9/]+)')) from public.areas where campanha = 2027;`) e ler as linhas: produtor, referência (Pr…), mercado, «Registo Válido» (Pendente / Válido / Inválido), data, cultura, quem processou.
- Contam as linhas de coco com data depois da última carga e «Registo Válido» diferente de «Inválido».

## 2. O KML
- Procurar em `~/Downloads` o `farmers-kml-*.kml` mais recente (Mac, Desktop Commander). Serve se for de depois da data mais recente das linhas do passo 1.
- Se não houver: não gravar nada e terminar com «Há N áreas novas no NAVUNA (técnicos: …). Exporte o KML: Cartografia › Exportação de KML, agência Palma, projecto Coco, cultura coco».
- Se houver: mover para `03_dados_dalmar/AAAAMMDD_navuna_kml/NAVUNA_areas_coco_Palma_AAAAMMDD.kml` (pasta do projecto no Mac) e correr `novos_2027.py` e `preparar.py` (cópias em `03_dados_dalmar/20261207_navuna_kml/`, mudar as datas e o KML anterior): dão os limites que não estavam no KML anterior, simplificados a 1 m, com o centro e a área.
- Área do passo 1 que não vem no KML (o NAVUNA às vezes deixa áreas de fora; a 07/12 voltar a exportar deu o mesmo ficheiro): ler o limite na página da área (Valdo, 07/12/2026: «Sim»). Na página do técnico, o link de cada linha abre `…/areas/<técnico>/<área>`; o mapa é Leaflet (react-leaflet): procurar o mapa pela fibra React do `.leaflet-container` (objecto com `_layers` e `_container`), a camada «Referência» tem a cor `#2A24CF`; confirmar que o nº de pontos é o de «Detalhes» (x ha (N pontos), ±1) e o nome «Vista de <produtor>». Navegar com `window.next.router.push` e ler em segundo plano (cada chamada de JavaScript tem 45 s). Simplificar a 1 m (Douglas-Peucker, anel partido no ponto mais longe do 1.º) e conferir a área com os ha da página. `poligono_fonte = 'NAVUNA (mapa da área, dd/mm/aaaa)'`.

## 3. Classificar cada limite novo
- O produtor já tem campos de 2025/2026 na app (`areas.pr`) e não é candidato → é uma nova medição de um campo antigo: NÃO carregar; vai para a lista «Limites corrigidos no NAVUNA» (`IMPORTAR_LIMITES_NAVUNA.md`, passo 3), que o Valdo aprova.
- Senão → campo de 2027:
  - candidato que não existe: `insert into public.candidatos (id, nome, comunidade, prioritario, fonte, activo, importado_em) values (<Pr…>, <nome com maiúsculas só no início>, <mercado>, false, 'Campo de 2027 medido no NAVUNA a dd/mm/aaaa por <técnico>, sem ter passado pela lista de interessados (os técnicos acrescentaram o produtor)…', true, now());` (os produtores medidos pelos técnicos ficam activos);
  - campo: `insert into public.areas (id = PR…-n seguinte, pr, area_n, produtor, comunidade, campanha = 2027, activa = true, na_rega = false, latitude, longitude (centro), poligono, poligono_fonte = 'NAVUNA (KML de dd/mm/aaaa)', area_m2, fonte = 'NAVUNA, Validação de Áreas: medida a dd/mm/aaaa por <técnico> (x.xx ha (N pontos)); estado no NAVUNA a dd/mm/aaaa: Pendente. Campanha 2027 (Valdo, 07/12/2026)')`, e uma linha em `alteracoes_areas` (campo 'poligono', user_id do Valdo);
  - o servidor cria sozinho o registo «Validado no NAVUNA» (`privado.cand_navuna_sync`, gatilhos v352/v356).
- Campo de 2027 que já está na app e cuja medição ficou «Inválido» no NAVUNA, com medição nova do mesmo produtor: substituir o limite (histórico em `alteracoes_areas` com o limite antigo). Valdo, 07/12/2026 (Pr228761).
- Limite que cai em 50 % ou mais dentro de um campo antigo da app: carregar e dizer na mensagem (v336, `areas.sobrepoe`).

## 4. Fecho
- Registo «Feito» no Notion (linha «Agrotecnia») e mensagem curta: campos carregados por técnico, candidatos novos, limites de campos antigos para o Valdo aprovar.
- Os técnicos que mediram recebem os campos no «O meu dia» («Validados no NAVUNA sem os 4 critérios», v354).

## Cargas feitas
- 05/12/2026: 14 campos (à mão).
- 07/12/2026: Mbuizi, Raul: Pr228613 (2), Pr228921, Pr228380, Pr228051 (2) + limite novo do Pr228761; Shella: Pr228081, Pr20412550 (Olumbe), Pr9812186, Pr33412186, Pr395271 (Namanengo); Nuro: Pr9712550, Pr9712551 (Mondlane); Essumaila: Pr2204551 (Farol). KML em `03_dados_dalmar/20261207_navuna_kml/`.
- 07/12/2026 (23:30): os 8 medidos nesse dia que não vinham no KML (exportado às 22:48 e de novo às 23:16, ficheiro igual), lidos no mapa de cada área: Nuro Pr9812254 (Mondlane); Gelson Pr9812550, Pr9812551, Pr9812552; Essumaila Pr33412532, Pr33412533, Pr33412550, Pr33412551 (Farol). Só encostam a campos vizinhos (≤ 5 % da área). Ficaram de fora, para a lista dos limites corrigidos: Pr2204656, Pr2204398 (Gelson), Pr033848 (Gelson), Pr033844 (Nuro, «Validado»), campos de 2025/2026.
- 09/12/2026 (Valdo: «Ontem não exportamos os validados do NAVUNA»): sem KML novo depois de 07/12 23:16; os 18 medidos a 08/12 por técnicos e supervisores lidos no mapa de cada área (Claude in Chrome; o JavaScript pelo AppleScript está desligado no Chrome). Nuro Pr9712562/63/64/65, Pr400654 (Mondlane); Raul Pr0112484, Pr0112478 (já «Validado» no NAVUNA: a página não mostra ha nem nº de pontos), Pr0112450 (Quionga); Essumaila Pr33412555/56/57/58 (Farol); Shella Pr33412191, Pr0112406, Pr33412198, Pr9812213 (Namanengo); Guidion Pr27612554, Pr227999 (Mbuizi). 11 candidatos novos. Encostam a campos vizinhos no máximo 11 % (Pr33412198 com PR228893-1). Ficaram de fora, para o Valdo decidir: Pr2257431 (Samugi, activista, Quirinde) e Pr2989881 (Marijane, activista, Quionga), produtores novos medidos por activistas; e 34 medições de campos de 2025/2026 feitas a 08–09/12 (sobretudo activistas). Dados em `03_dados_dalmar/20261209_navuna_mapa/`.
- 09/12/2026 (correcção): 7 dos candidatos criados nessa carga (Pr400654, Pr9712562, Pr9712564, Pr33412555/56/57/58) já existiam na app com o código `APP-…` (criados pelos técnicos, com os 4 critérios). Juntados pelo `navuna_ref` e os repetidos desligados. Antes de criar um candidato, procurar o mesmo nome entre os `APP-…` da comunidade.
- 09/12/2026 (tarde): 15 campos de 2027 (Shella 3, Nuro 4, Gelson 4, Guidion 4; lista no CLAUDE.md, v361). 4 ligados a candidatos que já existiam com outro código (`navuna_ref`), 3 candidatos novos.
- 09/12/2026 (noite): 5 campos de 2027 medidos a 07–08/12 em produtores que já tinham campos de 2025/2026 e que os técnicos confirmaram na app que são campos novos (Gelson 08/12, Nuro 08/12, Essumaila 09/12): PR2204656-2, PR2204398-2, PR033848-2 (Gelson, Farol), PR033844-2 (Nuro, Mondlane, 3,4 ha), PR228107-2 (Essumaila, Farol). Limites lidos no mapa de cada área (já «Validado» no NAVUNA). 4 candidatos novos; Assuade Silva Orembo já existia como APP-F0CF1EE4 (ligado pelo `navuna_ref`). Não tocam em campos da app. Regra seguida (Valdo, 09/12/2026): nas medições de produtores com campos de 2025/2026, pergunta-se pela app a quem mediu (campo novo 2027 / mesmo campo / outro campo antigo).
