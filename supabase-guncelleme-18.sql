-- Güneş Mobilya — güncelleme 18: Malzeme kütüphanesi (ADeko ve diğer üreticilerden aktarılan / elle eklenen malzemeler)
-- Supabase → SQL Editor'de çalıştırın (önceki güncellemelerden sonra). Tekrar çalıştırmak zarar vermez.
--
--  * malzeme_kutuphanesi : Güneş Mobilya'nın kendi malzeme kataloğu. Üreticiden bağımsızdır:
--             ADeko 22'den aktarılanlar, ileride AGT / Kastamonu Entegre / Yıldız Entegre / Egger vb. kataloglarından
--             gelenler ve elle eklenenler aynı tabloda durur. "kaynak" ve "kaynak_ad" nereden geldiğini saklar.
--  * Mevcut tablolara (katalog, katalog_gorseller, ayarlar "malzemeler" stok listesi) dokunulmaz.
--  * Doku resimleri özel "dosyalar" deposunda malzeme/<id>/ klasöründe durur (herkese açık değildir).
--  * Herkes (giriş yapan) okur; yalnız yönetici ekler / değiştirir / siler. Muhasebeci değiştiremez.

create table if not exists public.malzeme_kutuphanesi (
  id          text primary key default gen_random_uuid()::text,
  ad          text not null default '',
  uretici     text not null default '',
  seri        text not null default '',
  kod         text not null default '',
  kategori    text not null default '',
  renk        text not null default '',              -- ortalama renk, #rrggbb
  yuzey       text not null default '',              -- Mat / Yarı mat / Parlak ...
  parlaklik   numeric not null default 0,            -- 0–100 (yansıma gücü)
  puruzluluk  numeric not null default 0,            -- 0–100
  olcek       jsonb not null default '{}'::jsonb,    -- {u, v}
  yon         text not null default '',              -- Yok / Yatay / Dikey (doku yönü)
  etiketler   text not null default '',
  aciklama    text not null default '',
  kaynak      text not null default '',              -- "ADeko 22", "Elle eklendi", ...
  kaynak_ad   text not null default '',              -- kaynaktaki özgün ad (eşleştirme için)
  doku        jsonb not null default '{}'::jsonb,    -- {renk, normal, parlak, onizleme: depo yolları; kucuk: küçük önizleme}
  ek          jsonb not null default '{}'::jsonb,    -- kaynağın ham bilgileri (değiştirilmeden saklanır)
  olusma      bigint not null default 0,
  surum       bigint not null default 1,
  degisme     bigint not null default 0,
  degistiren  text not null default ''
);
create index if not exists malzeme_kutuphanesi_degisme on public.malzeme_kutuphanesi (degisme);
create index if not exists malzeme_kutuphanesi_kaynak on public.malzeme_kutuphanesi (kaynak, kaynak_ad);
alter table public.malzeme_kutuphanesi enable row level security;

drop policy if exists "okuma" on public.malzeme_kutuphanesi;
drop policy if exists "yonetici ekler" on public.malzeme_kutuphanesi;
drop policy if exists "yonetici degistirir" on public.malzeme_kutuphanesi;
drop policy if exists "yonetici siler" on public.malzeme_kutuphanesi;
create policy "okuma" on public.malzeme_kutuphanesi for select to authenticated using (true);
do $$ begin
  if to_regprocedure('public.yonetici_mi()') is not null then
    create policy "yonetici ekler" on public.malzeme_kutuphanesi for insert to authenticated with check (public.yonetici_mi());
    create policy "yonetici degistirir" on public.malzeme_kutuphanesi for update to authenticated using (public.yonetici_mi()) with check (public.yonetici_mi());
    create policy "yonetici siler" on public.malzeme_kutuphanesi for delete to authenticated using (public.yonetici_mi());
  else
    create policy "yonetici ekler" on public.malzeme_kutuphanesi for insert to authenticated with check (true);
    create policy "yonetici degistirir" on public.malzeme_kutuphanesi for update to authenticated using (true) with check (true);
    create policy "yonetici siler" on public.malzeme_kutuphanesi for delete to authenticated using (true);
  end if;
  if to_regprocedure('public.muhasebeci_mi()') is not null then
    drop policy if exists "muhasebeci eklemez" on public.malzeme_kutuphanesi;
    drop policy if exists "muhasebeci degistirmez" on public.malzeme_kutuphanesi;
    drop policy if exists "muhasebeci silmez" on public.malzeme_kutuphanesi;
    create policy "muhasebeci eklemez" on public.malzeme_kutuphanesi as restrictive for insert to authenticated with check (not public.muhasebeci_mi());
    create policy "muhasebeci degistirmez" on public.malzeme_kutuphanesi as restrictive for update to authenticated using (not public.muhasebeci_mi());
    create policy "muhasebeci silmez" on public.malzeme_kutuphanesi as restrictive for delete to authenticated using (not public.muhasebeci_mi());
  end if;
  if to_regprocedure('public.surum_damga()') is not null then
    drop trigger if exists surum_damga on public.malzeme_kutuphanesi;
    create trigger surum_damga before insert or update on public.malzeme_kutuphanesi for each row execute function public.surum_damga();
    drop trigger if exists silinen_kaydet on public.malzeme_kutuphanesi;
    create trigger silinen_kaydet after delete on public.malzeme_kutuphanesi for each row execute function public.silinen_kaydet();
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'malzeme_kutuphanesi') then
    alter publication supabase_realtime add table public.malzeme_kutuphanesi;
  end if;
end $$;

-- Supabase API'nin yeni tabloyu hemen görmesi için tablo listesini yenile
notify pgrst, 'reload schema';
