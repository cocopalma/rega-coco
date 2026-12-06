# Cenas dos vídeos «Como funciona a app Agrotecnia» (pt). Cada ponto: (texto com **negrito**, captura, marcas, tipo)
# marcas: índices de caixas.json da captura, ou [x, y, w, h] em píxeis do ecrã do telefone (390 de largura). tipo: "ok" (✓) ou "aviso" (!)
ACT = [
 dict(capa=True, tit="Como funciona\na app Agrotecnia", sub="Para os activistas de campo — Palma"),
 dict(tag="Entrar", tit="Entrar na app", pts=[
   ("Abra a app **Agrotecnia** no **Chrome**", "a00_entrada", [], "ok"),
   ("Toque em **Activista**", "a00_entrada", [0], "ok"),
   ("Escreva o seu **utilizador** e o **PIN** de 6 números", "a00_entrada", [1, 2], "ok"),
   ("Toque em **Entrar**", "a00_entrada", [3], "ok"),
   ("Não precisa de **sair** no fim do dia", "a00_entrada", [], "aviso")]),
 dict(tag="Começar o dia", tit="Pessoas hoje", pts=[
   ("Ao chegar, em **Pessoas hoje**, toque em **Registar**", "a01_hoje", [0], "ok"),
   ("Os sazonais estão de **férias**: normalmente trabalha **só o activista** (1)", "a02_quem_veio", [0], "ok"),
   ("Toque em **Guardar**", "a02_quem_veio", [1], "ok"),
   ("O número fica no **Hoje**", "a03_hoje_depois", [0], "ok")]),
 dict(tag="Os seus campos", tit="Os seus campos", pts=[
   ("Em **Campos** vê só os **seus campos**", "a04_campos", [1], "ok"),
   ("**Por fazer** mostra os campos que faltam", "a04_campos", [0], "ok"),
   ("No **Mapa**: laranja por fazer, amarelo em curso, verde concluído", "a05_mapa", [2], "ok"),
   ("**◎ Eu** mostra onde está", "a05_mapa", [1], "ok")]),
 dict(tag="Cava-roda e mulching", tit="Começar no campo", pts=[
   ("Abra o campo e toque em **Manutenção (cava-roda e mulching)**", "a06_ficha", [0], "ok"),
   ("Tem de estar **no campo**: a app lê o GPS", "a07_foto_inicio", [0], "ok"),
   ("Tire a **fotografia do início**, com a equipa", "a07_foto_inicio", [1], "ok")]),
 dict(tag="Cava-roda e mulching", tit="Durante o trabalho", pts=[
   ("Tire a **fotografia durante** o trabalho", "a09_durante", [0], "ok"),
   ("Quando acabar, toque em **Terminei — marcar o fim**", "a09_durante", [1], "ok")]),
 dict(tag="Cava-roda e mulching", tit="No fim, conte as plantas", pts=[
   ("Escreva as plantas com **cava-roda** feitas hoje", "a10_fim", [0], "ok"),
   ("E as plantas com **mulching** feitas hoje", "a10_fim", [1], "ok"),
   ("Números diferentes? Diga **porquê**", "a11_fim_motivo", [0], "ok"),
   ("Pessoas, **fotografia do fim** e **Marcar o fim e guardar**", "a11b_fim_gravar", [1, 2], "ok"),
   ("**Conte** as plantas: não escreva de cabeça", "a11b_fim_gravar", [], "aviso")]),
 dict(tag="Cava-roda e mulching", tit="Fica na ficha do campo", pts=[
   ("A ficha mostra o que **já foi feito** e o que **falta**", "a12_ficha_depois", [0], "ok"),
   ("Funciona **sem rede**: envia quando houver rede", "a12_ficha_depois", [], "ok"),
   ("Campo todo feito: o técnico **conclui** o campo", "a12_ficha_depois", [], "ok")]),
 dict(tag="Horário", tit="Das 06:00 às 14:30", pts=[
   ("Chegue ao primeiro campo até às **06:00**", "a14_depois_1430", [], "ok"),
   ("Depois das **14:30** não se começa um campo novo", "a14_depois_1430", [0], "ok"),
   ("O que já está em curso termina e conta", "a14_depois_1430", [], "ok"),
   ("Horas extras só com o **técnico** ou o **supervisor**", "a14_depois_1430", [], "aviso")]),
 dict(tag="Sem trabalho", tit="Dia sem actividade", pts=[
   ("No **Hoje**, toque em **Registar dia sem actividade**", "a15_hoje_cand", [[32, 673, 328, 58]], "ok"),
   ("Escolha o **motivo**: chuva, falta de material, outro…", "a13_dia_sem", [0], "ok"),
   ("Pode juntar uma **fotografia**", "a13b_dia_sem_fim", [0], "ok"),
   ("Toque em **Guardar**: o técnico confirma o motivo", "a13b_dia_sem_fim", [1], "ok")]),
 dict(tag="Campos 2027", tit="Validação dos campos 2027", pts=[
   ("Só nas **comunidades prioritárias**", "a15_hoje_cand", [0], "aviso"),
   ("No **Hoje**, toque em **Abrir a lista**", "a15_hoje_cand", [1], "ok"),
   ("Escolha o **produtor**", "a16_lista_cand", [0], "ok"),
   ("Toque em **Validação preliminar**", "a17_ficha_cand", [0], "ok")]),
 dict(tag="Campos 2027", tit="Validação preliminar", pts=[
   ("A app lê a **posição**: tem de estar no campo", "a18_preliminar", [0], "ok"),
   ("Escolha a **proposta**: validado, condicional ou não validado", "a18_preliminar", [1], "ok"),
   ("Condicional? Escreva a **condição**", "a18_preliminar", [2], "ok"),
   ("**Meça o campo** e tire as **fotografias**", "a18b_preliminar_fim", [0, 1], "ok"),
   ("Toque em **Gravar**: o técnico aprova ou desaprova", "a18b_preliminar_fim", [2], "ok")]),
 dict(tag="Medir a área", tit="Medir um campo sem limite", pts=[
   ("Na ficha do campo, toque em **Medir a área**", "a19_ficha_sem_limite", [0], "ok"),
   ("Toque em **Começar** e ande pela **borda** do campo, à volta toda", "a20_medir", [0, 1], "ok"),
   ("No fim, toque em **Terminar e gravar a área**", "a20_medir", [2], "ok"),
   ("Fica **à espera de aprovação** do técnico", "a20c_medir_gravado", [[16, 655, 358, 70]], "ok")]),
 dict(tag="Ajuda", tit="Problema ou ideia?", pts=[
   ("Toque na **lâmpada** no topo", "a21_sugestao", [0], "ok"),
   ("Escreva o que aconteceu; pode juntar uma **captura do ecrã**", "a21_sugestao", [1], "ok"),
   ("Toque em **Enviar a sugestão**: a resposta aparece no Hoje", "a21_sugestao", [2], "ok")]),
 dict(fim=True, tag="Regras de ouro", tit="Para não esquecer", pts=[
   ("Registe sempre **no campo**, com as **fotografias**", None, [], "ok"),
   ("**Conte** as plantas: não escreva de cabeça", None, [], "ok"),
   ("Comece o último campo antes das **14:30**", None, [], "ok"),
   ("Sem trabalho? Registe o **motivo** no mesmo dia", None, [], "ok"),
   ("Problema na app? Toque na **lâmpada** e fale com o técnico", None, [], "ok")]),
]
TEC = [
 dict(capa=True, tit="Como funciona\na app Agrotecnia", sub="Para os técnicos e os supervisores — Palma"),
 dict(tag="Entrar", tit="Entrar na app", pts=[
   ("Toque em **Técnico / Supervisor**", "t00_entrada", [0], "ok"),
   ("Escreva o seu **utilizador** e a **senha**", "t00_entrada", [1, 2], "ok"),
   ("Toque em **Entrar**", "t00_entrada", [3], "ok")]),
 dict(tag="O meu dia", tit="O meu dia", pts=[
   ("No campo das **06:00** às **14:30**", "t01_meudia", [], "ok"),
   ("As listas a **vermelho** têm de ser tratadas hoje", "t01_meudia", [0], "ok"),
   ("A sua **nota da semana**", "t01_meudia", [1], "ok"),
   ("**Fechar o dia** até às **18:00**", "t01_meudia", [2], "ok")]),
 dict(tag="O meu dia", tit="Cada equipa: trabalho ou motivo", pts=[
   ("Cada equipa tem **actividade** registada ou um **motivo**", "t02_equipas", [0], "ok"),
   ("Sem nada? Toque em **Registar o motivo**", "t02_equipas", [1], "ok"),
   ("Escolha o motivo e grave", "t04_motivo", [0], "ok"),
   ("Motivo escrito pelo activista: **confirme-o**", "t04_motivo", [], "aviso")]),
 dict(tag="O meu dia", tit="Medições por aprovar", pts=[
   ("O activista mediu um campo: aparece no **O meu dia**", "t03_fechar", [[20, 600, 340, 46]], "ok"),
   ("Toque em **Abrir a ficha e aprovar**", "t03_fechar", [[28, 722, 202, 46]], "ok"),
   ("**Aprovar** ou **recusar**: a recusa pede o motivo", "t03_fechar", [], "ok")]),
 dict(tag="O meu dia", tit="Dias anteriores e período", pts=[
   ("**‹** abre o dia anterior", "t06_dia_anterior", [0], "ok"),
   ("**Voltar a hoje**", "t06_dia_anterior", [1], "ok"),
   ("**Período**: a semana inteira", "t05_periodo", [0], "ok"),
   ("E as notas do **plano de melhoria**", "t05_periodo", [1], "ok")]),
 dict(tag="Plano de melhoria", tit="A nota da semana", pts=[
   ("Nota de **0 a 10** por semana", "t05_periodo", [1], "ok"),
   ("Conta a **presença** das 06:00 às 14:30 e o **fecho do dia** até às 18:00", "t05_periodo", [], "ok"),
   ("**5 campos visitados** por dia, **alertas** e **dúvidas** tratados", "t05_periodo", [], "ok"),
   ("**7 ou mais** cumpre · de 5 a 7 a melhorar · abaixo de 5 não cumpre", "t05_periodo", [], "aviso")]),
 dict(tag="Campos 2027", tit="Validação dos campos 2027", pts=[
   ("Meta: **5 campos visitados** por dia", "t07_hoje_cand", [0], "ok"),
   ("Toque em **Abrir a lista**", "t07_hoje_cand", [1], "ok"),
   ("**Por aprovar**: as validações dos activistas", "t08_lista_cand", [1], "ok"),
   ("Na ficha: **Validado**, **Condicional** ou **Não validado**", "t09_ficha_cand", [0, 1, 2], "ok")]),
 dict(tag="Campos 2027", tit="Registar a visita", pts=[
   ("**Validado**: o campo mede-se no **NAVUNA**", "t09_ficha_cand", [0], "ok"),
   ("**Condicional**: escreva a condição; limpo até **31/01/2027**", "t09_ficha_cand", [1], "ok"),
   ("**Não validado**: escolha o **motivo**", "t10_nao_validado", [1], "ok"),
   ("**Polígono** e **fotografias**, depois **Gravar**", "t10b_nao_validado_fim", [0, 1, 2], "ok")]),
 dict(tag="Campos 2027", tit="Aprovar a validação do activista", pts=[
   ("Na ficha, a **validação preliminar** do activista", "t11_preliminar_por_aprovar", [0], "ok"),
   ("**Aprovar** ou **Desaprovar**", "t11_preliminar_por_aprovar", [1], "ok"),
   ("O **motivo** é obrigatório", "t12_aprovar", [0], "ok"),
   ("Toque em **Gravar**", "t12_aprovar", [1], "ok")]),
 dict(tag="Ficha do campo", tit="Registar no campo", pts=[
   ("Na ficha do campo, em **Registar**:", "t13b_ficha_registar", [], "ok"),
   ("**Acompanhei a actividade**", "t13b_ficha_registar", [0], "ok"),
   ("**Inventário de plantas mórbidas**", "t13b_ficha_registar", [1], "ok"),
   ("**Fazer uma pergunta**", "t13b_ficha_registar", [2], "ok")]),
 dict(tag="Plantas mórbidas", tit="Inventário de plantas mórbidas", pts=[
   ("A app diz quantas **plantas verificar**", "t14_morbidas", [0], "ok"),
   ("Escolha o **percurso**: X, W, Z ou diagonal", "t14_morbidas", [1], "ok"),
   ("Escreva as **plantas mórbidas** encontradas", "t14b_morbidas_fim", [[16, 339, 358, 48]], "ok"),
   ("Duas **fotografias**: o campo e você com o activista", "t14b_morbidas_fim", [[16, 402, 358, 212]], "ok")]),
 dict(tag="Acompanhar", tit="Acompanhei a actividade", pts=[
   ("Tem de estar **no campo**", "t15_acompanhar", [], "ok"),
   ("Escolha a **actividade** que acompanhou", "t15_acompanhar", [0], "ok"),
   ("**Fotografia** da equipa a trabalhar", "t15_acompanhar", [1], "ok")]),
 dict(tag="Cava-roda e mulching", tit="Pela equipa e concluir", pts=[
   ("Pode registar a cava-roda **pela equipa**, com o motivo", "t13_ficha", [[16, 461, 358, 80]], "ok"),
   ("Campo todo feito? **Concluir o campo**", "t17_concluir", [2], "ok"),
   ("A app calcula a **sobrevivência indicativa**", "t17_concluir", [0], "ok"),
   ("Falta mulching? Diga **porquê**", "t17_concluir", [1], "ok")]),
 dict(tag="Horário", tit="Horas extras", pts=[
   ("Depois das **14:30** só se começa com **horas extras**", "t20_horas_extras", [], "ok"),
   ("Na equipa, toque em **Activar horas extras hoje**", "t20_horas_extras", [0], "ok"),
   ("Vale só para **essa equipa** e **esse dia**", "t20_horas_extras", [], "aviso")]),
 dict(tag="Áreas de expansão", tit="Avaliar uma área de expansão", pts=[
   ("No **Mapa**, abra a área de expansão", "t21_expansao_ficha", [], "ok"),
   ("**Registar a avaliação**: limpeza, água, dono e medição", "t21_expansao_ficha", [0], "ok"),
   ("A app diz se está **dentro da área**", "t22_expansao_avaliacao", [0], "ok"),
   ("**Registar trabalho na área**: limpeza, demarcação, reunião, visita", "t23_expansao_trabalho", [0], "ok"),
   ("Os campos dos produtores medem-se no **NAVUNA**", "t23_expansao_trabalho", [], "aviso")]),
 dict(tag="Dúvidas", tit="Dúvidas e orientações", pts=[
   ("No **Hoje**: **Fazer uma pergunta**", "t18_duvidas_cartao", [0], "ok"),
   ("Escolha o **assunto** e escreva a dúvida", "t19_duvida", [0, 1], "ok"),
   ("O técnico pergunta ao **supervisor**; o supervisor, à **coordenação**", "t19_duvida", [], "ok"),
   ("Responda em **24 horas**", "t19_duvida", [], "aviso")]),
 dict(fim=True, tag="Regras de ouro", tit="Para não esquecer", pts=[
   ("No campo das **06:00** às **14:30**", None, [], "ok"),
   ("Visite **5 campos** por dia na validação 2027", None, [], "ok"),
   ("Trate as listas do **O meu dia** no próprio dia", None, [], "ok"),
   ("**Feche o dia** até às **18:00**", None, [], "ok"),
   ("Problema na app? Toque na **lâmpada** no topo", None, [], "ok")]),
]
