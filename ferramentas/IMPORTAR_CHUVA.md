# Chuva do NAVUNA → app (v303, 01/12/2026)

Valdo (01/12/2026): «Enquanto não tiver API exportamos o Excel.» A app deixou de registar a chuva (v280); as leituras vêm do NAVUNA
(módulo Pluviosidade, lista «Colheitas»). Quando a VOID der uma API, isto passa a ser automático.

## Do lado do Valdo
No NAVUNA: Pluviosidade › Colheitas › «Exportar». O Excel fica nos Downloads do Mac com o nome `precipitação-DD-MM-AAAA_HH-MM.xlsx`.
Depois diz «importa a chuva».

## Do meu lado
1. No Mac (Desktop Commander; o ficheiro dos Downloads não passa para a nuvem: «hardlinked»), correr `ferramentas/chuva_navuna.py`
   sobre o Excel mais recente (`ls -t ~/Downloads/precipitação-*.xlsx | head -1`), desde 2 dias antes da última leitura já importada
   (`select max(data) from public.chuva_navuna;`). Sem `--compacto` (fica com o técnico, as coordenadas e a ligação da fotografia);
   `--compacto` só para importações grandes.
2. Correr o SQL no conector Supabase (execute_sql) e depois `select privado.chuva_navuna_ultima();` (última leitura de cada pluviómetro no mapa).
3. Conferir: `select count(*), max(data) from public.chuva_navuna;` e dizer ao Valdo quantas leituras entraram e até que dia.

## Regras
- Uma linha por leitura (id = ponto + data e hora). Importar o mesmo Excel de novo não duplica; a mesma leitura repetida no Excel entra uma vez.
- Os pontos casam com `pluviometros.codigo_origem` (20 pontos); um ponto novo no NAVUNA fica de fora até ser acrescentado aos pluviómetros.
- Painel › Chuva por comunidade: num dia com 2 ou mais leituras do mesmo ponto conta a soma (v331, 04/12/2026, Valdo: «sempre que se lê o pluviómetro, despeja-se água»).
- Primeira importação: 542 leituras de 01/10 a 29/11/2026 (Excel de 29/11, compacto). As leituras de Janeiro a Setembro ficam no NAVUNA.
