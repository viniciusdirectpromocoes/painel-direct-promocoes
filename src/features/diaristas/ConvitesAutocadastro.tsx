import { useEffect, useRef, useState } from "react";
import { copiarTexto } from "../../core/clipboard";
import { dataCurta } from "../../core/format";
import { supabase } from "../../core/supabase";
import { prefixoAutocadastro } from "./Autocadastro";
import type { Form } from "./CamposDiarista";

type Convite = {
  id: string;
  expira_em: string;
  revogado_em: string | null;
  enviado_em: string | null;
  revisado_em: string | null;
  cadastro: Omit<Form, "bloqueada"> | null;
};

function dataHora(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

export function ConvitesAutocadastro({ notificar }: { notificar: (texto: string) => void }) {
  const [convites, setConvites] = useState<Convite[]>([]);
  const [dias, setDias] = useState(3);
  const [link, setLink] = useState("");
  const [gerando, setGerando] = useState(false);
  const ultimaConsulta = useRef(0);
  const [erro, setErro] = useState("");

  async function carregar() {
    const consulta = ++ultimaConsulta.current;
    const { data, error } = await supabase.rpc("listar_convites_diarista");
    if (consulta !== ultimaConsulta.current) return;
    setErro(error ? "Não foi possível carregar os convites." : "");
    if (!error) setConvites((data ?? []) as Convite[]);
  }

  useEffect(() => { void carregar(); }, []);

  async function gerar() {
    setGerando(true);
    setErro("");
    const { data, error } = await supabase.rpc("gerar_convite_diarista", { validade_dias: dias });
    setGerando(false);
    if (error || typeof data !== "string") {
      setErro("Não foi possível gerar o convite.");
      return;
    }
    setLink(`${window.location.origin}/${prefixoAutocadastro}${data}`);
    await carregar();
  }

  async function atualizar(id: string, acao: "revogar" | "revisar") {
    const { data, error } = await supabase.rpc(acao === "revogar" ? "revogar_convite_diarista" : "revisar_autocadastro_diarista", { convite_id: id });
    if (error) {
      setErro("Não foi possível atualizar o convite.");
      return;
    }
    notificar(data === true ? acao === "revogar" ? "Convite revogado" : "Cadastro marcado como revisado" : "O convite já foi atualizado");
    if (acao === "revogar") setLink("");
    await carregar();
  }

  return (
    <section className="painel" aria-label="Convites de autocadastro">
      <div className="painel-topo">
        <h2>Convites de autocadastro</h2>
        <button type="button" className="link" onClick={() => void carregar()}>Atualizar lista</button>
      </div>
      <div className="autocadastro-acoes">
        <label className="campo">
          <span>Validade do link</span>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            <option value={1}>1 dia</option><option value={3}>3 dias</option><option value={7}>7 dias</option>
          </select>
        </label>
        <button type="button" className="botao primario mini" onClick={gerar} disabled={gerando}>Gerar convite</button>
      </div>
      {link && (
        <div className="autocadastro-acoes">
          <label className="campo autocadastro-link">
            <span>Link individual</span>
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
          </label>
          <button type="button" className="botao secundario mini" onClick={async () => {
            notificar(await copiarTexto(link) ? "Link copiado" : "Selecione o link e copie manualmente");
          }}>Copiar link</button>
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {convites.length > 0 && (
        <ul className="lista">
          {convites.map((convite) => {
            const { cadastro } = convite;
            const expirado = Date.parse(convite.expira_em) <= Date.now();
            const estado = convite.enviado_em ? convite.revisado_em ? "Revisado" : "Pendente de revisão" :
              convite.revogado_em ? "Revogado" : expirado ? "Expirado" : "Aguardando envio";
            return (
              <li key={convite.id} className="linha">
                <div className="linha-texto">
                  <strong>{cadastro?.nome ?? "Convite individual"}</strong>
                  <span>{estado} · {convite.enviado_em ? `Recebido em ${dataHora(convite.enviado_em)}` : `Válido até ${dataHora(convite.expira_em)}`}</span>
                  {cadastro && (
                    <details className="filtro-multiplo">
                      <summary>Ver dados enviados</summary>
                      <dl className="assistente-dados autocadastro-dados">
                        <dt>CPF</dt><dd>{cadastro.cpf}</dd>
                        <dt>Nascimento</dt><dd>{cadastro.dataNascimento ? dataCurta(cadastro.dataNascimento) : "Não informado"}</dd>
                        <dt>Telefone</dt><dd>{cadastro.telefone}</dd>
                        <dt>Endereço</dt><dd>{[cadastro.logradouro, cadastro.numero, cadastro.bairro, cadastro.cidade, cadastro.uf, cadastro.cep].filter(Boolean).join(", ")}</dd>
                        <dt>Experiência</dt><dd>{cadastro.setores.join(", ") || "Não informada"}</dd>
                        <dt>Trabalho atual</dt><dd>{cadastro.trabalhando ? cadastro.empresaAtual : "Desempregado"}</dd>
                        <dt>Disponibilidade</dt><dd>{cadastro.turnos.join(", ") || "Não informada"}</dd>
                        <dt>Locomoção</dt><dd>{cadastro.transportes.join(", ") || "Não informada"}</dd>
                        <dt>Região</dt><dd>{cadastro.regiao === "qualquer" ? "Qualquer região" : "Próxima ao endereço"}</dd>
                      </dl>
                      {!convite.revisado_em && <button type="button" className="link autocadastro-revisar" onClick={() => void atualizar(convite.id, "revisar")}>Marcar como revisado</button>}
                    </details>
                  )}
                  {!convite.enviado_em && !convite.revogado_em && !expirado && <button type="button" className="link perigo autocadastro-revisar" onClick={() => void atualizar(convite.id, "revogar")}>Revogar convite</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
