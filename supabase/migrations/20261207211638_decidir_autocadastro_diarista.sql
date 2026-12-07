alter table direct_autocadastro.convites
  add column decisao text check (decisao in ('aprovado', 'recusado')),
  add column decidido_em timestamptz;

create function direct_autocadastro.listar_convites_com_decisao()
returns table (id uuid, expira_em timestamptz, revogado_em timestamptz, enviado_em timestamptz,
  revisado_em timestamptz, cadastro jsonb, decisao text, decidido_em timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.expira_em, c.revogado_em, c.enviado_em, c.revisado_em, c.cadastro, c.decisao, c.decidido_em
  from direct_autocadastro.convites c where c.responsavel = (select auth.uid())
  order by c.criado_em desc;
$$;

create function public.listar_convites_diarista_com_decisao()
returns table (id uuid, expira_em timestamptz, revogado_em timestamptz, enviado_em timestamptz,
  revisado_em timestamptz, cadastro jsonb, decisao text, decidido_em timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from direct_autocadastro.listar_convites_com_decisao();
$$;

create function direct_autocadastro.gerar_convite_com_id(validade_dias integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  chave text := public.gerar_convite_diarista(validade_dias);
begin
  return (
    select jsonb_build_object('id', c.id, 'chave', chave)
    from direct_autocadastro.convites c
    where c.responsavel = (select auth.uid()) and c.chave_sha = sha256(convert_to(chave, 'UTF8'))
  );
end;
$$;

create function public.gerar_convite_diarista_com_id(validade_dias integer)
returns jsonb language sql security invoker set search_path = '' as $$
  select direct_autocadastro.gerar_convite_com_id(validade_dias);
$$;

create function direct_autocadastro.decidir_convite(convite_id uuid, nova_decisao text, versao_esperada timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  dono uuid := auth.uid();
  convite direct_autocadastro.convites%rowtype;
  painel public.painel_dados%rowtype;
  lista jsonb;
  diarista jsonb;
  cpf text;
  momento timestamptz;
begin
  if dono is null then
    raise exception using errcode = '42501', message = 'Sessão necessária.';
  end if;
  if nova_decisao is null or nova_decisao not in ('aprovado', 'recusado') then
    raise exception using errcode = '22023', message = 'Decisão inválida.';
  end if;

  select c.* into convite from direct_autocadastro.convites c
  where c.id = convite_id and c.responsavel = dono
    and c.enviado_em is not null and c.revogado_em is null
  for update;
  if not found or convite.decisao is not null then
    return jsonb_build_object('status', 'indisponivel');
  end if;

  if nova_decisao = 'aprovado' then
    select p.* into painel from public.painel_dados p where p.user_id = dono for update;
    if not found then
      if versao_esperada is not null then return jsonb_build_object('status', 'conflito'); end if;
      insert into public.painel_dados(user_id) values (dono)
        on conflict (user_id) do nothing returning * into painel;
      if not found then return jsonb_build_object('status', 'conflito'); end if;
    elsif painel.atualizado_em is distinct from versao_esperada then
      return jsonb_build_object('status', 'conflito');
    end if;

    lista := coalesce(painel.conteudo->'diaristas', '[]'::jsonb);
    cpf := regexp_replace(convite.cadastro->>'cpf', '[^0-9]', '', 'g');
    if exists (select 1 from jsonb_array_elements(lista) d
      where regexp_replace(d->>'cpf', '[^0-9]', '', 'g') = cpf) then
      return jsonb_build_object('status', 'cpf_duplicado');
    end if;

    momento := greatest(clock_timestamp(), painel.atualizado_em + interval '1 microsecond');
    diarista := convite.cadastro || jsonb_build_object(
      'id', convite.id, 'nome', btrim(convite.cadastro->>'nome'), 'bloqueada', false, 'criadoEm', momento,
      'empresaAtual', case when (convite.cadastro->>'trabalhando')::boolean then btrim(convite.cadastro->>'empresaAtual') else '' end
    );
    update public.painel_dados p
      set conteudo = jsonb_set(p.conteudo, '{diaristas}', jsonb_build_array(diarista) || lista),
          atualizado_em = momento
      where p.user_id = dono;
  end if;

  update direct_autocadastro.convites c
    set decisao = nova_decisao, decidido_em = clock_timestamp(), revisado_em = coalesce(c.revisado_em, clock_timestamp())
    where c.id = convite.id;
  return jsonb_build_object('status', nova_decisao, 'diarista', diarista, 'versao', momento);
end;
$$;

create function public.decidir_autocadastro_diarista(convite_id uuid, nova_decisao text, versao_esperada timestamptz default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select direct_autocadastro.decidir_convite(convite_id, nova_decisao, versao_esperada);
$$;

grant usage on schema direct_autocadastro to authenticated;
revoke all on function direct_autocadastro.decidir_convite(uuid, text, timestamptz),
  public.decidir_autocadastro_diarista(uuid, text, timestamptz),
  direct_autocadastro.listar_convites_com_decisao(), public.listar_convites_diarista_com_decisao(),
  direct_autocadastro.gerar_convite_com_id(integer), public.gerar_convite_diarista_com_id(integer)
  from public, anon, authenticated;
grant execute on function direct_autocadastro.decidir_convite(uuid, text, timestamptz),
  public.decidir_autocadastro_diarista(uuid, text, timestamptz),
  direct_autocadastro.listar_convites_com_decisao(), public.listar_convites_diarista_com_decisao(),
  direct_autocadastro.gerar_convite_com_id(integer), public.gerar_convite_diarista_com_id(integer)
  to authenticated;
