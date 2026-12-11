# Novos produtores do NAVUNA → candidatos 2027 na Agrotecnia

Regra (Valdo, 06/12/2026): «Cada vez que o NAVUNA tiver novos produtores deves exportar para o Agrotecnia.»
Corre todos os dias (tarefa agendada «Agrotecnia — novos produtores do NAVUNA»). O NAVUNA é só de leitura. Nunca escrever nem guardar telefones.

## 1. Ler o NAVUNA
- No Chrome do Valdo (extensão Claude in Chrome), com a sessão dele. Nunca escrever a senha: se aparecer o ecrã de entrada, parar e dizer «Sessão do NAVUNA expirada: o Valdo tem de entrar».
- Página Produtores: `https://jfs.void.co.mz/pt/companies/101199e4-de6e-4467-aeaf-0d2c7407db33/campaigns/a50bc101-1353-471c-b276-21b94aa5b263/farmers`.
- Último registo já na app: `select max(data_registo) from public.candidatos;` (Supabase, projecto fgzdqnvobgfzjetbbxcm).
- Filtro «Data de Registo»: desse dia até hoje (o próprio dia entra, para apanhar o que foi registado depois da última leitura). O calendário abre com dois meses; a 1.ª data tocada é o início, a 2.ª o fim. Confirmar no botão do filtro o intervalo escolhido.
- Ler a tabela com JavaScript, página a página até à última: referência (coluna 2), nome (3), mercado (6), estado (7), data de registo (9). A coluna do telemóvel não se lê.

## 2. Ver quais são novos
- Novos = referências que ainda não estão em `public.candidatos` (activas ou não).
- Comunidade = mercado, tirando «Palma » do início; Bagala Miando → Bagala, Quionga Lipoca → Quionga, Muaha → Muah, Olumbe Duminga → Olumbe.
- Muangaza não entra (área descartada, Valdo 06/12/2026).
- Produtores introduzidos à mão na app (v349, Valdo 07/12/2026: «Quando o NAVUNA as tiver, o nome tem de ser igual»): antes de gravar, procurar cada novo em
  `select id, nome, comunidade from public.candidatos where criado_por is not null and navuna_ref is null;`
  com a mesma comunidade e o mesmo nome (`privado.nome_norm(nome) = privado.nome_norm(<nome do NAVUNA>)`). Se houver: não criar outro candidato;
  `update public.candidatos set navuna_ref = <ref>, data_registo = <data>, fonte = fonte || ' · no NAVUNA ' || <ref> where id = <id APP->;`
  (as visitas ficam no candidato APP-). Nome parecido mas não igual (2 palavras em comum): não juntar, dizer ao Valdo na mensagem.

## 3. Prioritário e data de engajamento (Mac, Desktop Commander)
- Prioritário = o produtor está no Excel dos 79 prioritários `~/Downloads/20261206_reunioes_2027_758_novos_79_prioridades_700_nao_identificados_2026_.xlsx` (colunas «Comunidade» e «Nome do Produtor»): mesma comunidade e mesmo nome (iguais, ou com pelo menos 2 palavras em comum e um contido no outro, sem acentos; regra `mesmo()` de `06_validacao_2027/candidatos_20261206b.py`).
- Data de engajamento = 1.ª data da coluna «Reuniões» do Excel `~/Downloads/20261206_reunioes_2027_758_novos_79_prioridades_700_nao_identificados_2026.xlsx` (sem o «_» final), pelo mesmo nome na mesma comunidade; senão fica vazia.
- Se os Excel não estiverem acessíveis: prioritário = falso, data vazia, e dizê-lo na mensagem.

## 4. Gravar
```sql
insert into public.candidatos (id, nome, comunidade, data_registo, data_engajamento, prioritario, fonte, activo)
values (<ref>, <nome>, <comunidade>, <data>, <data_engajamento ou null>, <prioritario>, 'NAVUNA', privado.cand_fase1(<comunidade>, <prioritario>))
on conflict (id) do nothing;
```
- Só ficam activos (visíveis na app) os da 1.ª fase: comunidade prioritária ou produtor prioritário (Valdo, 06/12/2026). Os outros ficam guardados com `activo = false`.
- Não apagar nem desactivar candidatos já existentes.

## 4b. Novo ou já no projecto (Valdo, 11/12/2026: «todos os produtores que venham do NAVUNA como interessados consigamos saber se são novos ou já fazem parte do projecto»; não precisa de estar na app)
- Para cada novo, comparar com os campos de 2025 e 2026 (`areas` com `campanha` diferente de 2027): 1) mesmo código PR → «Já no projecto»; 2) senão `privado.nome_norm(produtor) = privado.nome_norm(nome)` → «Nome igual a produtor do projecto (outro PR)», dizer o PR e a comunidade; 3) senão, na mesma comunidade, mesmo 1.º nome e 2 nomes (com mais de 3 letras) em comum → «Nome parecido (rever)»; senão «Novo».
- Dizer na mensagem quantos de cada e os nomes dos três primeiros grupos. Lista completa de 11/12/2026: `Agrotecnia_Interessados 2027 novos ou ja no projecto_20261211.xlsx` (398 candidatos: 19 já no projecto, 7 nome igual, 21 parecidos, 351 novos).

## 5. Fecho
- Sem novos: terminar com uma linha «NAVUNA: sem produtores novos (último registo dd/mm)». Não registar no Notion.
- Com novos: registo «Feito» no painel do Notion (skill fecho-de-sessao, linha «Agrotecnia») e mensagem curta: novos por comunidade, quantos ficaram activos (1.ª fase) e quantos guardados fora da 1.ª fase, prioritários encontrados, comunidades que não estão em `candidatos_comunidades`.
