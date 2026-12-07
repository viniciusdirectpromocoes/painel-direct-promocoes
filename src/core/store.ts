import { useCallback, useEffect, useRef, useState } from "react";
import type { Dados, Diarista } from "./types";
import { supabase } from "./supabase";

const VAZIO: Dados = {
  diaristas: [], lojas: [], pedidos: [], lancamentos: [], setoresExtras: [], setoresPedidosExtras: [],
  tarifasRedes: [], tarifasSetores: [], jornadas: {},
};

export type StatusAprovacao = "aprovado" | "indisponivel" | "conflito" | "cpf_duplicado" | "erro";

/**
 * Dados de um usuário, guardados no Supabase (tabela painel_dados).
 * Carrega ao entrar e salva sozinho, com uma pequena pausa para não gravar a cada tecla.
 */
export function useDados(usuarioId: string) {
  const [dados, setDados] = useState<Dados>(VAZIO);
  const [carregado, setCarregado] = useState(false);
  const [erroSync, setErroSync] = useState("");
  const versao = useRef<string | null | undefined>(undefined);
  const salvo = useRef<Dados>(VAZIO);
  const atual = useRef<Dados>(VAZIO);
  const fila = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let ativo = true;
    versao.current = undefined;
    setCarregado(false);

    (async () => {
      const { data, error } = await supabase
        .from("painel_dados")
        .select("conteudo, atualizado_em")
        .eq("user_id", usuarioId)
        .maybeSingle();
      if (!ativo) return;
      if (error) {
        setErroSync("Não foi possível carregar seus dados. Verifique a conexão.");
      } else {
        const inicial = { ...VAZIO, ...((data?.conteudo as Partial<Dados> | undefined) ?? {}) };
        versao.current = data?.atualizado_em ?? null;
        salvo.current = inicial;
        atual.current = inicial;
        setDados(inicial);
        setErroSync("");
      }
      setCarregado(true);
    })();

    return () => {
      ativo = false;
    };
  }, [usuarioId]);

  const salvar = useCallback(async () => {
    if (versao.current === undefined) return false;
    const estado = atual.current;
    if (estado === salvo.current) return true;
    const ultimaGravacao = versao.current === null ? 0 : Date.parse(versao.current);
    const registro = { conteudo: estado, atualizado_em: new Date(Math.max(Date.now(), ultimaGravacao + 1)).toISOString() };
    const tabela = supabase.from("painel_dados");
    const gravacao = versao.current === null
      ? tabela.upsert({ user_id: usuarioId, ...registro }, { onConflict: "user_id", ignoreDuplicates: true })
      : tabela.update(registro).eq("user_id", usuarioId).eq("atualizado_em", versao.current);
    const { data, error } = await gravacao.select("atualizado_em").maybeSingle();
    if (error || !data) {
      setErroSync(error ? "Não foi possível salvar. Verifique a conexão." : "O painel mudou em outra sessão. Recarregue a página antes de continuar.");
      return false;
    }
    versao.current = data.atualizado_em;
    salvo.current = estado;
    setErroSync("");
    return true;
  }, [usuarioId]);

  const enfileirar = useCallback(<T,>(operacao: () => Promise<T>) => {
    const tarefa = fila.current.then(operacao);
    fila.current = tarefa.catch(() => undefined);
    return tarefa;
  }, []);

  useEffect(() => {
    if (!carregado) return;
    atual.current = dados;
    if (dados === salvo.current) return;
    const t = window.setTimeout(() => {
      void enfileirar(salvar).catch(() => setErroSync("Não foi possível salvar. Verifique a conexão."));
    }, 600);
    return () => window.clearTimeout(t);
  }, [carregado, dados, enfileirar, salvar]);

  function aprovarAutocadastro(conviteId: string): Promise<StatusAprovacao> {
    return enfileirar(async (): Promise<StatusAprovacao> => {
      if (!await salvar()) return "erro";
      const { data, error } = await supabase.rpc("decidir_autocadastro_diarista", {
        convite_id: conviteId,
        nova_decisao: "aprovado",
        versao_esperada: versao.current,
      });
      if (error || !data) return "erro";
      const resultado = data as { status: StatusAprovacao; diarista?: Diarista; versao?: string };
      if (resultado.status !== "aprovado") return resultado.status;
      const { diarista, versao: novaVersao } = resultado;
      if (!diarista || !novaVersao) return "erro";

      versao.current = novaVersao;
      const antes = salvo.current;
      const incluir = (estado: Dados) => ({ ...estado, diaristas: upsert(estado.diaristas, diarista) });
      const atualizado = incluir(antes);
      salvo.current = atualizado;
      atual.current = atual.current === antes ? atualizado : incluir(atual.current);
      setDados((estado) => estado === antes ? atualizado : incluir(estado));
      return "aprovado";
    }).catch(() => "erro");
  }

  return { dados, setDados, carregado, erroSync, aprovarAutocadastro };
}

type ComId = { id: string };

/** Insere ou substitui um item pelo id, mantendo a ordem. */
export function upsert<T extends ComId>(lista: T[], item: T): T[] {
  const i = lista.findIndex((x) => x.id === item.id);
  if (i === -1) return [item, ...lista];
  return lista.map((x, j) => (j === i ? item : x));
}
