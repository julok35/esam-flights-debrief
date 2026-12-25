-- Cartes de couverture synchronisées entre appareils et reliées aux debriefs (voir docs/SUPABASE.md).
-- Mêmes règles d'accès que les fiches : tous les membres voient et modifient toutes les cartes.
-- À exécuter une fois dans le SQL Editor, après 20261104120000_fiches.sql. Peut être relancé sans risque.

create table if not exists public.cartes (
  carte_id text primary key,
  -- Debrief relié. Pas de clé étrangère : la carte peut arriver avant sa fiche, ou rester sans debrief
  debrief_id text,
  -- Date de dernière modification de la carte : la plus récente l'emporte
  maj timestamptz not null,
  supprime boolean not null default false,
  -- Titre, vols et bornes de la recherche (null une fois supprimée)
  data jsonb,
  -- Trajectoires et orientations de caméra, compactées par l'appli. Téléchargées seulement à l'ouverture de la carte
  donnees text check (donnees is null or length(donnees) <= 20000000),
  modifie_par uuid default auth.uid(),
  recu_le timestamptz not null default now()
);
create index if not exists cartes_debrief_idx on public.cartes (debrief_id);

-- Une version plus ancienne n'écrase jamais une version plus récente
create or replace function public.cartes_garder_la_plus_recente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.maj < old.maj then
    return null;
  end if;
  new.modifie_par := auth.uid();
  new.recu_le := now();
  return new;
end;
$$;
drop trigger if exists cartes_plus_recente on public.cartes;
create trigger cartes_plus_recente
  before update on public.cartes
  for each row execute function public.cartes_garder_la_plus_recente();

alter table public.cartes enable row level security;
drop policy if exists "membres lisent" on public.cartes;
drop policy if exists "membres ajoutent" on public.cartes;
drop policy if exists "membres modifient" on public.cartes;
create policy "membres lisent" on public.cartes for select to authenticated using ((select public.est_membre()));
create policy "membres ajoutent" on public.cartes for insert to authenticated with check ((select public.est_membre()));
create policy "membres modifient" on public.cartes for update to authenticated
  using ((select public.est_membre())) with check ((select public.est_membre()));
-- Pas de suppression réelle depuis l'appli : une carte supprimée garde une ligne supprime = true, sans contenu.

revoke all on public.cartes from anon;
grant select, insert, update on public.cartes to authenticated;

-- Fait connaître la nouvelle table à l'API REST sans attendre
notify pgrst, 'reload schema';
