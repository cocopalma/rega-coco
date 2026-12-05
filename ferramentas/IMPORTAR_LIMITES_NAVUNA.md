# Limites dos campos a partir do NAVUNA

Regra do Valdo (04 e 05/12/2026): os técnicos medem os campos no NAVUNA e voltamos a exportar do NAVUNA. A carga só preenche os campos que ainda não têm limite na app.

## 1.ª carga (04/12/2026)
- Fonte: NAVUNA › Cartografia › Exportação de Dados GIS/KML › KML. Filtros: agência Palma, projecto Coco, cultura coco.
- Ficheiro no Mac: `03_dados_dalmar/20261204_navuna_kml/NAVUNA_areas_coco_Palma_20261204.kml`. Scripts na mesma pasta:
  - `casar_navuna.py`: proposta;
  - `preparar_envio.py`: limites simplificados a 2 m.
- Casamento pelo PR. Contam dois casos:
  - o ponto do campo fica dentro do limite ou a ≤ 50 m dele, e não há outro limite do mesmo PR a ≤ 50 m;
  - sem ponto, o PR tem 1 campo na app e 1 limite no NAVUNA.
- Um limite que serve a dois campos fica de fora.
- Gravados: 752 campos. 42 deles ficaram também com a coordenada (centro do limite).
  - `poligono_fonte` = «NAVUNA (KML de 04/12/2026)».
  - Histórico em `alteracoes_areas`, campos 'poligono' e 'coordenada', em nome do Valdo.
  - Função temporária `tmp_gravar_limites_navuna`, chamada do Mac com uma chave. Apagar no fim de cada carga.

## Próximas cargas
1. Exportar o KML de novo (mesmos filtros) e guardar com a data no nome numa pasta nova `03_dados_dalmar/AAAAMMDD_navuna_kml/`.
2. Campos sem limite na app: correr `casar_navuna.py` e `preparar_envio.py` e gravar como na 1.ª carga, com a data nova em `poligono_fonte`.
3. Limites já carregados do NAVUNA e depois corrigidos no NAVUNA (pouco provável). Para cada campo:
   - condição: o limite actual ainda é o do NAVUNA (`poligono_fonte` começa por «NAVUNA» e a última alteração 'poligono' é a da carga);
   - comparar com o limite novo do mesmo PR;
   - se o centro mudou mais de 5 m ou a área mais de 5 %, vai para uma lista «Limites corrigidos no NAVUNA» que o Valdo aprova;
   - com a aprovação, o limite novo substitui o antigo. O antigo fica no histórico.
4. Limites medidos na app (activista, técnico ou supervisor) ou vindos do KMZ do Dalmar nunca são substituídos sem decisão do Valdo.
   - Se o NAVUNA tiver um limite muito diferente (mesmos critérios), entram na lista só como informação.
5. Apagar a função temporária e registar a carga aqui e no CLAUDE.md.
