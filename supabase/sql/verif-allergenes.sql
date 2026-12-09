-- LAVA Hub Cuisine — vérification du calcul des allergènes d'une fiche recette (fr_allergenes et ses déclencheurs).
-- À coller dans Supabase > SQL Editor après toute modification de ce calcul. Tout se passe dans une transaction
-- ANNULÉE à la fin : rien n'est gardé. Pas d'erreur = tout est juste ; une erreur dit quel cas est faux.
begin;
do $$
declare a uuid; b uuid; c uuid; r uuid; r2 uuid; l text[];
begin
  insert into public.fiches (nom, allergenes, ingredients) values ('VERIF A', to_jsonb('Soja'::text), '[]') returning id into a;
  insert into public.fiches (nom, allergenes, ingredients)
    values ('VERIF B', '["Gluten"]', jsonb_build_array(jsonb_build_object('nom', 'VERIF A', 'ficheId', a))) returning id into b;
  insert into public.fiches (nom, allergenes, ingredients)
    values ('VERIF C', '""', jsonb_build_array(jsonb_build_object('nom', 'VERIF B', 'ficheId', b), jsonb_build_object('nom', 'sel'))) returning id into c;
  -- boucle A → C → B → A : le calcul ne doit pas tourner sans fin
  update public.fiches set ingredients = jsonb_build_array(jsonb_build_object('nom', 'VERIF C', 'ficheId', c)) where id = a;

  -- 1. fiches liées à tous les niveaux + allergène coché sur un élément écrit à la main
  insert into public.fiches_recette (nom, statut, allergenes, sous_recettes)
    values ('VERIF PLAT', 'archive', '', jsonb_build_array(jsonb_build_object('id', c, 'grammage', ''),
            jsonb_build_object('text', 'LIEU JAUNE', 'grammage', '', 'allergenes', jsonb_build_array('Poisson'))))
    returning id into r;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert l @> array['Gluten', 'Poisson', 'Soja'] and cardinality(l) = 3, '1. sous-fiches et élément écrit à la main : ' || array_to_string(l, ', ');

  -- 2. allergène ajouté sur une fiche utilisée à travers deux autres : le plat suit
  update public.fiches set allergenes = '["Soja", "Sésame"]' where id = a;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert l @> array['Gluten', 'Poisson', 'Soja', 'Sésame'] and cardinality(l) = 4, '2. allergène d''une sous-fiche modifié : ' || array_to_string(l, ', ');

  -- 3. lien retiré des ingrédients d'une fiche : le plat perd ce qui venait de là
  update public.fiches set ingredients = '[]' where id = c;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert l = array['Poisson'], '3. lien retiré des ingrédients : ' || array_to_string(l, ', ');

  -- 4. allergène décoché sur l'élément écrit à la main
  update public.fiches_recette set sous_recettes = jsonb_build_array(jsonb_build_object('id', c, 'grammage', ''), jsonb_build_object('text', 'LIEU JAUNE', 'grammage', '')) where id = r;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert cardinality(l) = 0, '4. allergène décoché sur un élément : ' || array_to_string(l, ', ');

  -- 5. lien direct cassé : la liste enregistrée est gardée (jamais en baisse)
  insert into public.fiches_recette (nom, statut, allergenes, sous_recettes)
    values ('VERIF LIEN CASSE', 'archive', 'Lactose', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'grammage', ''))) returning id into r2;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r2;
  assert l = array['Lactose'], '5. lien cassé : ' || array_to_string(l, ', ');

  -- 6. sous-fiche supprimée : son lien est retiré des ingrédients, et le plat perd ses allergènes
  update public.fiches set ingredients = jsonb_build_array(jsonb_build_object('nom', 'VERIF B', 'ficheId', b)) where id = c;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert l @> array['Gluten', 'Soja', 'Sésame'] and cardinality(l) = 3, '6a. lien remis : ' || array_to_string(l, ', ');
  delete from public.fiches where id = b;
  select public.allerg_liste(to_jsonb(allergenes)) into l from public.fiches_recette where id = r;
  assert cardinality(l) = 0, '6b. sous-fiche supprimée : ' || array_to_string(l, ', ');
end $$;
rollback;
