create schema if not exists direct_autocadastro;
revoke all on schema direct_autocadastro from public, anon, authenticated;

create table direct_autocadastro.convites (
  id uuid primary key default gen_random_uuid(),
  responsavel uuid not null references auth.users(id) on delete cascade,
  chave_sha bytea not null unique,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  revogado_em timestamptz,
  enviado_em timestamptz,
  revisado_em timestamptz,
  cadastro jsonb
);

create index convites_responsavel_criado_idx
  on direct_autocadastro.convites(responsavel, criado_em desc);
alter table direct_autocadastro.convites enable row level security;
revoke all on direct_autocadastro.convites from public, anon, authenticated;

create function public.gerar_convite_diarista(validade_dias integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  responsavel_id uuid := auth.uid();
  chave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if responsavel_id is null then
    raise exception using errcode = '42501', message = 'Sessão necessária.';
  end if;
  if validade_dias is null or validade_dias not in (1, 3, 7) then
    raise exception using errcode = '22023', message = 'Validade inválida.';
  end if;
  insert into direct_autocadastro.convites (responsavel, chave_sha, expira_em)
    values (responsavel_id, sha256(convert_to(chave, 'UTF8')), now() + make_interval(days => validade_dias));
  return chave;
end;
$$;

create function public.verificar_convite_diarista(chave text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(chave ~ '^[a-f0-9]{64}$', false) and exists (
    select 1 from direct_autocadastro.convites c
    where c.chave_sha = sha256(convert_to(chave, 'UTF8'))
      and c.expira_em > now() and c.revogado_em is null and c.enviado_em is null
  );
$$;

create function public.enviar_autocadastro_diarista(chave text, cadastro jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cpf text := regexp_replace(cadastro->>'cpf', '[^0-9]', '', 'g');
  telefone text := regexp_replace(cadastro->>'telefone', '[^0-9]', '', 'g');
  cep text := regexp_replace(cadastro->>'cep', '[^0-9]', '', 'g');
  digito integer;
  n integer;
  dados_limpos jsonb;
begin
  if not public.verificar_convite_diarista(chave) then return false; end if;
  if jsonb_typeof(cadastro) is distinct from 'object' or octet_length(cadastro::text) > 12000 then
    raise exception using errcode = '22023', message = 'Cadastro inválido.';
  end if;
  if exists (
    select 1 from unnest(array['nome','cpf','telefone','cep','dataNascimento','logradouro','numero','bairro','cidade','uf','empresaAtual','regiao']) campo
    where jsonb_typeof(cadastro->campo) is distinct from 'string'
  ) or exists (
    select 1 from unnest(array['setores','turnos','transportes']) campo
    where jsonb_typeof(cadastro->campo) is distinct from 'array'
  ) or jsonb_typeof(cadastro->'trabalhando') is distinct from 'boolean'
    or cadastro->>'nome' !~ '[^[:space:]]' or cadastro->>'numero' !~ '[^[:space:]]'
    or (cadastro->'trabalhando' = 'true'::jsonb and cadastro->>'empresaAtual' !~ '[^[:space:]]')
    or cadastro->>'regiao' not in ('qualquer', 'proximo')
    or cpf !~ '^[0-9]{11}$' or cpf = repeat(left(cpf, 1), 11)
    or telefone !~ '^([0-9]{10,11}|55[0-9]{10,11})$' or cep !~ '^[0-9]{8}$' then
    raise exception using errcode = '22023', message = 'Cadastro inválido.';
  end if;
  for n in 9..10 loop
    select sum(substr(cpf, i, 1)::integer * (n + 2 - i)) * 10 % 11 into digito
      from generate_series(1, n) i;
    if (case when digito = 10 then 0 else digito end) <> substr(cpf, n + 1, 1)::integer then
      raise exception using errcode = '22023', message = 'CPF inválido.';
    end if;
  end loop;
  if not ((cadastro->'turnos') <@ '["manha","tarde","noite","integral"]'::jsonb)
    or not ((cadastro->'transportes') <@ '["Carro","Moto","Bike","Ônibus","Uber"]'::jsonb)
    or exists (select 1 from jsonb_array_elements(cadastro->'setores') setor where jsonb_typeof(setor) <> 'string') then
    raise exception using errcode = '22023', message = 'Opções inválidas.';
  end if;

  select jsonb_object_agg(campo, cadastro->campo) into dados_limpos
  from unnest(array['nome','cpf','telefone','cep','dataNascimento','logradouro','numero','bairro','cidade','uf','empresaAtual','regiao','setores','turnos','transportes','trabalhando']) campo;

  update direct_autocadastro.convites c
    set cadastro = dados_limpos, enviado_em = clock_timestamp()
    where c.chave_sha = sha256(convert_to(chave, 'UTF8'))
      and c.expira_em > clock_timestamp() and c.revogado_em is null and c.enviado_em is null;
  return found;
end;
$$;

create function public.listar_convites_diarista()
returns table (id uuid, expira_em timestamptz, revogado_em timestamptz, enviado_em timestamptz, revisado_em timestamptz, cadastro jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.expira_em, c.revogado_em, c.enviado_em, c.revisado_em, c.cadastro
  from direct_autocadastro.convites c where c.responsavel = (select auth.uid())
  order by c.criado_em desc;
$$;

create function public.revogar_convite_diarista(convite_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update direct_autocadastro.convites c set revogado_em = clock_timestamp()
  where c.id = convite_id and c.responsavel = (select auth.uid())
    and c.revogado_em is null and c.enviado_em is null and c.expira_em > clock_timestamp();
  return found;
end;
$$;

create function public.revisar_autocadastro_diarista(convite_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update direct_autocadastro.convites c set revisado_em = clock_timestamp()
  where c.id = convite_id and c.responsavel = (select auth.uid())
    and c.enviado_em is not null and c.revisado_em is null;
  return found;
end;
$$;

revoke all on function public.gerar_convite_diarista(integer), public.listar_convites_diarista(),
  public.revogar_convite_diarista(uuid), public.revisar_autocadastro_diarista(uuid),
  public.verificar_convite_diarista(text), public.enviar_autocadastro_diarista(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.gerar_convite_diarista(integer), public.listar_convites_diarista(),
  public.revogar_convite_diarista(uuid), public.revisar_autocadastro_diarista(uuid) to authenticated;
grant execute on function public.verificar_convite_diarista(text), public.enviar_autocadastro_diarista(text, jsonb)
  to anon, authenticated;
