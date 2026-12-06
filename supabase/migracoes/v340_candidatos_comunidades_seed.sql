-- v340: comunidades dos candidatos 2027 — prioridade (tabela do Valdo enviada ao Neil a 06/12/2026, Sheet1 de
-- 20261205_NAVUNA_areas_pendentes_desde_2026-10-29.xlsx), técnico e supervisor (activistas.tecnico/supervisor da comunidade;
-- novas comunidades pela divisão de 30/09: Barabarane, Muah, Bagala, Incularino, Quelimane, Palma Sede → Gelson), reunião de
-- engajamento da comunidade (Engajamento_2027_comunidades.csv da sessão de engajamento). Sem técnico conhecido: null.
insert into public.candidatos_comunidades (comunidade, prioritaria, motivo, taxa, tecnico, supervisor, com_activistas, data_engajamento) values
 ('Senga RAL',  true,  'Taxa ≥ 55%', 0.791, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Senga', null),
 ('Quitunda',   true,  'Taxa ≥ 55%', 0.723, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Quitunda', null),
 ('Namanengo',  true,  'Taxa ≥ 55%', 0.654, 'Manuel Felix Shella', 'Nuro Antonio Culete', 'Namanengo', '2026-10-29'),
 ('Mondlane',   true,  'Taxa ≥ 55%', 0.624, 'Manuel Felix Shella', 'Nuro Antonio Culete', 'Mondlane', '2026-10-30'),
 ('Palma Sede', true,  'Taxa ≥ 55%', 0.613, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', null),
 ('Farol',      true,  'Taxa ≥ 55%', 0.612, 'Guidion Cristovao', 'Raul Miquilage', 'Farol', '2026-11-20'),
 ('Quionga',    true,  'Taxa ≥ 55%', 0.597, 'Guidion Cristovao', 'Raul Miquilage', 'Quionga', '2026-11-07'),
 ('Olumbe',     true,  'Taxa ≥ 55%', 0.584, 'Manuel Felix Shella', 'Nuro Antonio Culete', 'Olumbe', '2026-11-23'),
 ('Patacua',    true,  'Taxa ≥ 55%', 0.553, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Patacua', '2026-11-14'),
 ('Maganja',    true,  'Taxa ≥ 55%', 0.552, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Maganja', '2026-11-24'),
 ('Senga',      true,  'Excepção (decisão 25/11)', 0.548, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Senga', null),
 ('Quiwia',     true,  'Excepção (decisão 29/11)', 0.463, 'Guidion Cristovao', 'Raul Miquilage', 'Quiwia', null),
 ('Matapata',   true,  'Comunidade nova', null, null, null, null, '2026-11-11'),
 ('Barabarane', true,  'Comunidade nova', null, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', null),
 ('Mbuizi',     true,  'Comunidade nova', null, null, null, null, null),
 ('Quelimane',  true,  'Sem taxa de sobrevivência', null, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', '2026-11-12'),
 ('Quirinde',   false, 'Taxa < 55%', 0.531, 'Guidion Cristovao', 'Raul Miquilage', 'Quirinde', '2026-11-04'),
 ('Muah',       false, 'Taxa < 55%', 0.523, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', null),
 ('Bagala',     false, 'Taxa < 55%', 0.515, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', '2026-11-17'),
 ('Macala',     false, 'Taxa < 55%', 0.484, 'Essumaila Carlos Assane', 'Raul Miquilage', 'Macala', '2026-11-02'),
 ('Incularino', false, 'Taxa < 55%', 0.391, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Palma', '2026-11-18'),
 ('Manguna',    false, 'Taxa < 55%', 0.354, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Manguna', null),
 ('Ncumbi',     false, 'Taxa < 55%', 0.228, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Ncumbi', '2026-11-05'),
 ('Ncalanga',   false, 'Taxa < 55%', 0.179, 'Gelson Manuel Jamal Januario', 'Nuro Antonio Culete', 'Ncalanga', '2026-11-03'),
 ('Mangala',    false, 'Orientação do director (27/11)', null, 'Essumaila Carlos Assane', 'Raul Miquilage', null, null),
 ('Muangaza',   false, 'Área invalidada (decisão de 06/12)', null, null, null, null, null)
on conflict (comunidade) do update set prioritaria = excluded.prioritaria, motivo = excluded.motivo, taxa = excluded.taxa, tecnico = excluded.tecnico,
  supervisor = excluded.supervisor, com_activistas = excluded.com_activistas, data_engajamento = excluded.data_engajamento, actualizado_em = now();
