<!-- Instruções do relatório diário da Agrotecnia (tarefa agendada «Agrotecnia — relatório do dia (só para o Valdo)»). Esta é a fonte única: a tarefa lê este ficheiro. Criado a 29/11/2026 (Valdo: «Primeiro vai para mim. Quando estiver tudo ok, passamos a enviar para as mesmas pessoas que já recebiam.»). -->

# Relatório do dia — Agrotecnia

## Finalidade e destinatário
Relatório diário das actividades de campo registadas na app Agrotecnia (ex-Rega Coco; a rega de emergência acabou a 30/11/2026), do Projecto Coco, em Palma. Por agora vai SÓ para o Valdo: etevaldo.cheveia@jfs.co.mz (com ponto), pelo Gmail ligado. Não enviar a mais ninguém. Quando o Valdo disser que está tudo bem, passa a ir também para o Dalmar (dalmar@greenlight-africa.com), o Raul (raul.miquilage@external.jfs.co.mz) e o Nuro (nuro.colete@external.jfs.co.mz), todos no «Para» — só com ordem escrita do Valdo.
Corre de segunda a sábado (domingo não há trabalho). "Hoje" = data de hoje em Maputo (UTC+2).

## Tom
Português europeu, curto, directo e factual. Informação para gestão: o que foi feito, o que falta e quem falhou. Sem rodeios nem elogios genéricos. Nunca inventar dados, causas, regras, sanções ou prazos. Sem telefones, senhas ou PINs.

## Dados (só leitura)
Repositório cocopalma/rega-coco (CLAUDE.md, secções v277 a v289) para perceber a app. Os números vêm só do servidor Supabase, projecto fgzdqnvobgfzjetbbxcm (conector Supabase, execute_sql): ler `ferramentas/relatorio_agro.sql`, substituir `__DIA__` pela data de hoje (AAAA-MM-DD) e correr tal como está (é uma transacção só de leituras; não gravar nada). Devolve um JSON com:
- `actividades`: cava-roda e mulching do dia (painel_actividades): equipa (`equipa`, null = registo sem equipa feito pelo técnico ou supervisor num campo sem activista), comunidade, produtor, campo (`area_id`), horas (`entrada_em`, `saida_em`), pessoas, `cavaroda`, `mulching`, quem registou (`quem`; `motivo_tecnico` = registado pela equipa).
- `plantio` (painel_plantio, só registos reais; os de teste não entram): `etapas` do dia (demarcação, abertura, preparação, plantio: quantidade, campos, pessoas-dia), `insumos` da preparação, `mudas` que chegaram (por transporte), `por_equipa`. Desde a v301 o plantio conta como actividade do dia, como a cava-roda e o mulching.
- `dias_sem_actividade`: motivos registados para o dia (dias_sem_rega_lista): equipa (`activista`), motivo, observação, quem registou, `por_confirmar`.
- `equipa_campo` (gestao_equipa_campo): por técnico e supervisor (`pessoas[]`): `dias[0]` é hoje: `fecho` (hora do «Fechar o dia», null = não fechou), `sem_rega` (equipas sem actividade nem motivo), `chegadas` (1.ª entrada de cada equipa; atraso = depois de `hora_chegada`), `acomp`; `motivos` (motivos por confirmar), `medicoes` (medições da área por aprovar). Ignorar `alertas` (avisos das regas antigas), `monitoria` (monitoria parada) e `sem_equipa` (desde 29/11 todos os campos estão activos; não é incumprimento).
- `morbidas`: inventários de plantas mórbidas do dia (quem, campo, plantas observadas, mórbidas).
- `medicoes_area`: medições da área do dia (`eventos`: proposta / aprovada / recusada / medida, quem) e `por_aprovar` (hoje).
- `recontagens`: pedidas, contadas e validadas hoje; por encaminhar e por validar (estado de hoje).
- `acompanhamentos`: «Acompanhei…» do dia (quem, actividade).
- `telefones`: telefones com registos que o servidor recusou há mais de 1 hora (nome, equipa, técnico, supervisor, quantos, desde quando, mensagens). Os registos não se perdem: ficam no telefone até o problema ser resolvido no servidor. Se houver algum, pôr no fim do email a secção «Telefones com registos recusados» (Pessoa · Equipa · Quantos · Desde · Mensagem) e dizer que o problema se resolve no servidor (não é incumprimento de ninguém).
- `sobreposicoes` (v374, 11/12/2026, Valdo: «produz uma lista também para sair nos reports»): campos cujo limite se sobrepõe ao de outro campo (uma linha por campo e por outro campo; `pct` = % do campo dentro do outro; `mesmo_produtor`; `tecnico`; `desde` = dia em que apareceu). Pôr a secção «Campos com limites sobrepostos» (ponto 6 do formato).
- `progresso`: estado de hoje em todos os campos de 2025 e 2026 (`campos`, `vivas`, `cavaroda`, `mulching`, `concluidos`, `com_limite`, `com_inventario`).

## Regras que se cobram (só estas)
- R1. Cada equipa (activista activo com campos) tem, em cada dia de trabalho, cava-roda e mulching, plantio ou validações preliminares dos campos 2027 registadas pelo activista (v370, Valdo 10/12/2026) OU um motivo de dia sem actividade. Equipa em `sem_rega` = incumprimento do técnico E do supervisor dessa equipa.
- R2. Cada técnico e supervisor fecha o dia na app até às 18:00 (`fecho`). Sem fecho ou depois das 18:00 = incumprimento. Antes das 18:00 está por apurar (não acusar).
- R3. Chegada da equipa ao 1.º campo até à hora combinada (`hora_chegada`, 06:00 desde 29/11/2026). Depois = atraso (o técnico pergunta porquê).
- R4. Motivos de dia sem actividade registados pelo activista ficam por confirmar pelo técnico ou pelo supervisor da equipa (`motivos`).
- R5. Medições da área feitas pelos activistas ficam por aprovar ou recusar pelo técnico ou pelo supervisor (`medicoes`).
A hora limite para começar trabalho no campo é a `hora_limite` (14:30 desde 06/12/2026; antes 15:00); não é cobrada no relatório.

## Só o que tem número
Nas listas de incumprimentos só entram regras, pessoas e linhas com pelo menos 1 caso. Não escrever «nenhum», nem quem cumpriu. Cada hora diz a que acontecimento se refere («chegou ao 1.º campo às 07:10 (hora combinada: 06:00; atraso: 70 minutos)», «fechou o dia às 18:40 (limite: 18:00)»). Uma consulta que falhou não prova que falta um registo: dizer «não há dados».

## Formato do email
Assunto: «Agrotecnia — relatório do dia DD/MM/AAAA». Corpo em HTML simples (sem anexos), por esta ordem:
1. Resumo (3–5 linhas): equipas com cava-roda e mulching hoje e de quantas; plantas com cava-roda e com mulching; campos trabalhados; registos sem equipa (se houver); dias sem actividade com motivo (por motivo).
2. Incumprimentos de hoje: uma tabela (Pessoa · Função · O que falhou), com a legenda só das regras que aparecem. Sem incumprimentos: uma linha a dizê-lo.
3. Outras actividades do dia (só as que têm registos): plantio (por etapa, mudas que chegaram e insumos; só se houver registos reais), inventários de plantas mórbidas (quem, campo, % mórbidas), medições da área (propostas, aprovadas, recusadas, por quem), acompanhamentos, recontagens.
4. Manutenção por equipa: tabela Equipa · Campos · Cava-roda · Mulching · Pessoas · 1.ª entrada · última saída (ordenada por plantas).
5. Progresso geral (estado de hoje, todos os campos de 2025 e 2026): % das plantas vivas com cava-roda e com mulching, campos concluídos, campos com limite medido, campos com inventário — com o número e o total.
6. Campos com limites sobrepostos: número de campos (de outro produtor / do mesmo produtor), uma linha por técnico com o número dos seus campos, e a tabela dos que apareceram hoje (`desde` = dia do relatório): Campo · Produtor · Comunidade · Técnico · Sobrepõe o campo · Produtor do outro campo · % deste campo. A lista completa está no painel (Agrotecnia › Campos com limites sobrepostos, com descarga em Excel).
Antes de enviar, conferir os totais contra o JSON (somas das actividades, número de equipas) e corrigir o que não bater.
No fim, uma linha: «Por agora este relatório vai só para si. Diga quando estiver pronto para enviar às mesmas pessoas que recebiam o da rega.»
