import { useEffect, useRef, useState, type FormEvent } from "react";
import { SETORES } from "../../core/constants";
import { supabase } from "../../core/supabase";
import { CamposDiarista, novoFormularioDiarista, validarDiarista } from "./CamposDiarista";

export const prefixoAutocadastro = "#/autocadastro/";

export function Autocadastro({ token }: { token: string }) {
  const [form, setForm] = useState(novoFormularioDiarista);
  const [estado, setEstado] = useState<"carregando" | "aberto" | "indisponivel" | "falha" | "enviado">("carregando");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const envioEmCurso = useRef(false);

  useEffect(() => {
    let ativo = true;
    if (!/^[a-f0-9]{64}$/.test(token)) {
      setEstado("indisponivel");
      return;
    }
    void (async () => {
      const { data, error } = await supabase.rpc("verificar_convite_diarista", { chave: token });
      if (ativo) setEstado(error ? "falha" : data === true ? "aberto" : "indisponivel");
    })();
    return () => { ativo = false; };
  }, [token]);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (envioEmCurso.current) return;
    const problema = validarDiarista(form);
    setErro(problema);
    if (problema) return;
    envioEmCurso.current = true;
    setEnviando(true);
    try {
      const { bloqueada: _bloqueada, ...cadastro } = form;
      const { data, error } = await supabase.rpc("enviar_autocadastro_diarista", {
        chave: token,
        cadastro: { ...cadastro, nome: cadastro.nome.trim(), empresaAtual: cadastro.trabalhando ? cadastro.empresaAtual.trim() : "" },
      });
      if (error?.code === "22023") setErro("Confira os campos do cadastro e tente novamente.");
      else if (error) setErro("Não foi possível enviar. Tente novamente.");
      else if (data === true) {
        setEstado("enviado");
        setForm(novoFormularioDiarista());
      } else setEstado("indisponivel");
    } finally {
      envioEmCurso.current = false;
      setEnviando(false);
    }
  }

  return (
    <main className="autocadastro-pagina">
      <section className="painel">
        <header>
          <h1>Cadastro de diarista</h1>
          <p className="muted">Direct Promoções</p>
        </header>
        {estado === "carregando" && <p role="status">Verificando convite…</p>}
        {estado === "falha" && <p role="alert">Não foi possível verificar o convite. Atualize a página para tentar novamente.</p>}
        {estado === "indisponivel" && <p role="status">Convite indisponível. Peça um novo link à equipe da Direct.</p>}
        {estado === "enviado" && <p role="status">Cadastro recebido! A equipe da Direct vai revisar seus dados.</p>}
        {estado === "aberto" && (
          <form className="form" onSubmit={enviar} noValidate>
            <CamposDiarista form={form} setForm={setForm} erro={erro} todosSetores={SETORES} />
            {erro && <p className="erro" role="alert">{erro}</p>}
            <div className="acoes">
              <button type="submit" className="botao primario" disabled={enviando}>{enviando ? "Enviando…" : "Enviar cadastro"}</button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
