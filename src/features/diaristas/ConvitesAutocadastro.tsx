import { useEffect, useRef, useState } from "react";
import { copiarTexto } from "../../core/clipboard";
import { dataCurta } from "../../core/format";
import { supabase } from "../../core/supabase";
import type { StatusAprovacao } from "../../core/store";
import { prefixoAutocadastro } from "./Autocadastro";
import type { Form } from "./CamposDiarista";

type Convite = {
  id: string;
  expira_em: string;
  revogado_em: string | null;
  enviado_em: string | null;
  revisado_em: string | null;
  decisao: "aprovado" | "recusado" | null;
  decidido_em: string | null;
  cadastro: Omit<Form, "bloqueada"> | null;
};

const SITUACOES = {
  aguardando: "Aguardando envio",
  pendente: "Pendente de decisão",
  aprovado: "Aprovado",
  recusado: "Recusado",
  revogado: "Revogado",
  expirado: "Expirado",
};
type Situacao = keyof typeof SITUACOES;

function situacao(convite: Convite, agora: number): Situacao {
  if (convite.decisao) return convite.decisao;
  if (convite.enviado_em) return "pendente";
  if (convite.revogado_em) return "revogado";
  return Date.parse(convite.expira_em) <= agora ? "expirado" : "aguardando";
}

function dataHora(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

type Props = {
  visivel: boolean;
  notificar: (texto: string) => void;
  aprovarAutocadastro: (id: string) => Promise<StatusAprovacao>;
};

export function ConvitesAutocadastro({ visivel, notificar, aprovarAutocadastro }: Props) {
  const [convites, setConvites] = useState<Convite[]>([]);
  const [dias, setDias] = useState(3);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [ultimoConvite, setUltimoConvite] = useState("");
  const [gerando, setGerando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | Situacao>("todos");
  const ultimaConsulta = useRef(0);
  const [erro, setErro] = useState("");

  async function carregar(limparErro = true) {
    const consulta = ++ultimaConsulta.current;
    setCarregando(true);
    const { data, error } = await supabase.rpc("listar_convites_diarista_com_decisao");
    if (consulta !== ultimaConsulta.current) return;
    setCarregando(false);
    if (error || limparErro) setErro(error ? "Não foi possível carregar os convites." : "");
    if (!error) setConvites((data ?? []) as Convite[]);
  }

  useEffect(() => { if (visivel) void carregar(); }, [visivel]);

  async function gerar() {
    setGerando(true);
    setErro("");
    const { data, error } = await supabase.rpc("gerar_convite_diarista_com_id", { validade_dias: dias });
    setGerando(false);
    if (error || typeof data?.id !== "string" || typeof data?.chave !== "string") {
      setErro("Não foi possível gerar o convite.");
      return;
    }
    const { id, chave } = data;
    setLinks((atuais) => ({ ...atuais, [id]: `${window.location.origin}/${prefixoAutocadastro}${chave}` }));
    setUltimoConvite(id);
    await carregar();
  }

  async function atualizar(id: string, acao: "revogar" | "aprovado" | "recusado") {
    if (ocupado || (acao === "recusado" && !window.confirm("Recusar este cadastro?"))) return;
    setOcupado(id);
    setErro("");
    try {
      if (acao === "revogar") {
        const { data, error } = await supabase.rpc("revogar_convite_diarista", { convite_id: id });
        if (error) throw error;
        notificar(data ? "Convite revogado" : "O convite já foi atualizado");
      } else {
        const status = acao === "aprovado" ? await aprovarAutocadastro(id) : await recusar(id);
        switch (status) {
          case "aprovado": notificar("Cadastro aprovado e incluído na lista"); break;
          case "recusado": notificar("Cadastro recusado"); break;
          case "cpf_duplicado": setErro("Este CPF já está na lista. O cadastro existente foi preservado."); return;
          case "conflito": setErro("O painel mudou em outra sessão. Recarregue a página e tente novamente."); return;
          case "indisponivel": notificar("O convite já foi atualizado"); break;
          default: throw new Error("Falha ao registrar a decisão.");
        }
      }
      await carregar(false);
    } catch {
      setErro("Não foi possível atualizar o convite.");
    } finally {
      setOcupado(null);
    }
  }

  async function recusar(id: string) {
    const { data, error } = await supabase.rpc("decidir_autocadastro_diarista", { convite_id: id, nova_decisao: "recusado" });
    if (error) throw error;
    return data?.status;
  }

  async function copiarLink(link: string) {
    notificar(await copiarTexto(link) ? "Link copiado" : "Selecione o link e copie manualmente");
  }

  const agora = Date.now();
  const ultimo = convites.find((convite) => convite.id === ultimoConvite);
  const link = !ultimo || situacao(ultimo, agora) === "aguardando" ? links[ultimoConvite] : undefined;
  const visiveis = convites.filter((convite) => filtro === "todos" || situacao(convite, agora) === filtro);

  return (
    <section className="painel" aria-label="Convites de autocadastro">
      <div className="painel-topo">
        <h2>Convites de autocadastro</h2>
        <button type="button" className="link" disabled={carregando} onClick={() => void carregar()}>Atualizar lista</button>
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
          <button type="button" className="botao secundario mini" onClick={() => void copiarLink(link)}>Copiar link</button>
        </div>
      )}
      <label className="campo autocadastro-filtro">
        <span>Situação</span>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
          <option value="todos">Todos os convites</option>
          {Object.entries(SITUACOES).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
        </select>
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {carregando && convites.length === 0 ? <p className="vazio" role="status">Carregando convites…</p> :
        visiveis.length === 0 ? <p className="vazio">Nenhum convite nesta situação.</p> : (
        <ul className="lista">
          {visiveis.map((convite) => {
            const { cadastro } = convite;
            const estado = situacao(convite, agora);
            return (
              <li key={convite.id} className="linha">
                <div className="linha-texto">
                  <strong>{cadastro?.nome ?? "Convite individual"}</strong>
                  <span>{SITUACOES[estado]} · {convite.enviado_em ? `Recebido em ${dataHora(convite.enviado_em)}` : `Válido até ${dataHora(convite.expira_em)}`}</span>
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
                    </details>
                  )}
                  {cadastro && estado === "pendente" && (
                    <div className="autocadastro-acoes">
                      <button type="button" className="botao primario mini" disabled={ocupado !== null} onClick={() => void atualizar(convite.id, "aprovado")}>Aprovar</button>
                      <button type="button" className="botao secundario mini autocadastro-recusar" disabled={ocupado !== null} onClick={() => void atualizar(convite.id, "recusado")}>Recusar</button>
                    </div>
                  )}
                  {estado === "aguardando" && (
                    <div className="autocadastro-acoes">
                      {links[convite.id] && convite.id !== ultimoConvite && (
                        <button type="button" className="link autocadastro-revisar" onClick={() => void copiarLink(links[convite.id])}>Copiar link</button>
                      )}
                      <button type="button" className="link perigo autocadastro-revisar" disabled={ocupado !== null} onClick={() => void atualizar(convite.id, "revogar")}>Revogar convite</button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
