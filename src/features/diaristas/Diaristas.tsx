import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Dados, Diarista, SetDados } from "../../core/types";
import { upsert, type StatusAprovacao } from "../../core/store";
import { uid } from "../../core/format";
import { copiarTexto } from "../../core/clipboard";
import { SETORES } from "../../core/constants";
import { formataCpf, formataTelefone, telefoneNacional, telefoneValido } from "../../core/mascaras";
import { disponivel, resumoDisponibilidade, resumoLocomocao, statusDiarista } from "../../core/regras";
import { AnimatedNumber } from "../../components/AnimatedNumber";
import { CamposDiarista, novoFormularioDiarista, validarDiarista, type Form } from "./CamposDiarista";
import { ConvitesAutocadastro } from "./ConvitesAutocadastro";
import "../../styles/forms.css";

type Props = {
  dados: Dados;
  setDados: SetDados;
  notificar: (t: string) => void;
  aprovarAutocadastro: (id: string) => Promise<StatusAprovacao>;
};

export function Diaristas({ dados, setDados, notificar, aprovarAutocadastro }: Props) {
  const [form, setForm] = useState<Form>(novoFormularioDiarista);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [mostrarConvites, setMostrarConvites] = useState(false);
  const [novoSetor, setNovoSetor] = useState<string | null>(null);

  const todosSetores = useMemo(() => [...SETORES, ...dados.setoresExtras], [dados.setoresExtras]);

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const buscaTelefone = /^[\d()+\s-]+$/.test(termo) ? telefoneNacional(termo) : "";
    return dados.diaristas
      .filter((d) =>
        `${d.nome} ${d.cpf} ${d.telefone} ${formataTelefone(d.telefone)} ${d.bairro} ${d.cidade} ${d.setores.join(" ")} ${d.transportes.join(" ")}`
          .toLowerCase()
          .includes(termo) || (buscaTelefone !== "" && telefoneNacional(d.telefone).includes(buscaTelefone)),
      )
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [dados.diaristas, busca]);

  const total = dados.diaristas.length;
  const totalDisponiveis = dados.diaristas.filter(disponivel).length;
  const totalBloqueadas = dados.diaristas.filter((d) => d.bloqueada).length;

  // Fecha a janela com Esc.
  useEffect(() => {
    if (!formAberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") fecharForm();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [formAberto]);

  function adicionarSetor() {
    const nome = (novoSetor ?? "").trim();
    if (!nome) return;
    const existente = todosSetores.find((s) => s.toLowerCase() === nome.toLowerCase());
    const valorFinal = existente ?? nome;
    if (!existente) {
      setDados((d) => ({ ...d, setoresExtras: [...d.setoresExtras, nome] }));
    }
    setForm((f) => (f.setores.includes(valorFinal) ? f : { ...f, setores: [...f.setores, valorFinal] }));
    setNovoSetor(null);
    notificar("Setor cadastrado");
  }

  function abrirCadastro() {
    setEditandoId(null);
    setForm(novoFormularioDiarista());
    setErro("");
    setNovoSetor(null);
    setFormAberto(true);
  }

  function fecharForm() {
    setFormAberto(false);
    setEditandoId(null);
    setForm(novoFormularioDiarista());
    setErro("");
    setNovoSetor(null);
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    const problema = validarDiarista(form);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro("");
    const original = dados.diaristas.find((d) => d.id === editandoId);
    const item: Diarista = {
      ...form,
      nome: form.nome.trim(),
      empresaAtual: form.trabalhando ? form.empresaAtual.trim() : "",
      id: editandoId ?? uid(),
      criadoEm: original?.criadoEm ?? new Date().toISOString(),
    };
    setDados((d) => ({ ...d, diaristas: upsert(d.diaristas, item) }));
    notificar(editandoId ? "Diarista atualizada" : "Diarista cadastrada");
    fecharForm();
  }

  function editar(d: Diarista) {
    setEditandoId(d.id);
    setErro("");
    setNovoSetor(null);
    const { id: _id, criadoEm: _criado, ...resto } = d;
    void _id;
    void _criado;
    setForm({
      ...resto,
      telefone: telefoneValido(resto.telefone) ? formataTelefone(resto.telefone) : resto.telefone,
      turnos: resto.turnos ?? [],
    });
    setFormAberto(true);
  }

  function alternarBloqueio(d: Diarista) {
    setDados((estado) => ({
      ...estado,
      diaristas: estado.diaristas.map((x) => (x.id === d.id ? { ...x, bloqueada: !x.bloqueada } : x)),
    }));
    notificar(d.bloqueada ? "Diarista desbloqueada" : "Diarista bloqueada");
  }

  function excluir(d: Diarista) {
    if (!window.confirm(`Excluir ${d.nome}? Essa ação não pode ser desfeita.`)) return;
    setDados((estado) => ({ ...estado, diaristas: estado.diaristas.filter((x) => x.id !== d.id) }));
    notificar("Diarista excluída");
  }

  async function copiarIdentificacao(diarista: Diarista) {
    const partes = diarista.nome.trim().split(/\s+/);
    const nome = partes.length > 3 ? `${partes[0]} ${partes[partes.length - 1]}` : partes.join(" ");
    const cpf = diarista.cpf.replace(/\D/g, "").length === 11 ? formataCpf(diarista.cpf) : diarista.cpf.trim();
    const copiado = await copiarTexto(`${nome}\nCPF: ${cpf}`);
    notificar(copiado ? "Nome e CPF copiados" : "Não foi possível copiar. Selecione os dados e copie.");
  }

  return (
    <section>
      <header className="cabeca rise">
        <h1>Diaristas</h1>
        <p className="muted">Lista de diaristas para encontrar a pessoa certa para cada diária.</p>
      </header>

      <div className="kpis kpis-3">
        <article className="kpi kpi-blue rise">
          <span className="kpi-rotulo">Diaristas cadastrados</span>
          <strong className="kpi-valor"><AnimatedNumber value={total} format={(n) => Math.round(n).toString()} /></strong>
        </article>
        <article className="kpi kpi-lime rise" style={{ animationDelay: "60ms" }}>
          <span className="kpi-rotulo">Disponíveis</span>
          <strong className="kpi-valor"><AnimatedNumber value={totalDisponiveis} format={(n) => Math.round(n).toString()} /></strong>
        </article>
        <article className="kpi kpi-red rise" style={{ animationDelay: "120ms" }}>
          <span className="kpi-rotulo">Bloqueados</span>
          <strong className="kpi-valor"><AnimatedNumber value={totalBloqueadas} format={(n) => Math.round(n).toString()} /></strong>
        </article>
      </div>

      <div className="diaristas-visoes" role="group" aria-label="Seções de diaristas">
        <button type="button" className={`botao mini ${mostrarConvites ? "secundario" : "primario"}`} aria-pressed={!mostrarConvites} onClick={() => setMostrarConvites(false)}>Lista de diaristas</button>
        <button type="button" className={`botao mini ${mostrarConvites ? "primario" : "secundario"}`} aria-pressed={mostrarConvites} onClick={() => setMostrarConvites(true)}>Convites de autocadastro</button>
      </div>

      <div hidden={!mostrarConvites}>
        <ConvitesAutocadastro visivel={mostrarConvites} notificar={notificar} aprovarAutocadastro={aprovarAutocadastro} />
      </div>
      <section className="painel rise diaristas-lista" hidden={mostrarConvites} style={{ animationDelay: "120ms" }}>
        <div className="painel-topo">
          <h2>Lista ({total})</h2>
          <button type="button" className="botao primario mini" onClick={abrirCadastro}>+ Cadastrar</button>
        </div>
        <input
          className="busca"
          type="search"
          placeholder="Buscar por nome, CPF, telefone, bairro, setor ou locomoção"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar diaristas"
        />

        {total === 0 ? (
          <p className="vazio">Nenhuma diarista cadastrada ainda. Clique em "+ Cadastrar" para começar.</p>
        ) : lista.length === 0 ? (
          <p className="vazio">Nada encontrado para "{busca}".</p>
        ) : (
          <div className="tabela-wrap tabela-diaristas-wrap" role="region" aria-label="Lista de diaristas" tabIndex={0}>
            <table className="tabela tabela-diaristas" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col">Nome</th>
                  <th scope="col">CPF</th>
                  <th scope="col">Telefone</th>
                  <th scope="col">Status</th>
                  <th scope="col">WhatsApp</th>
                  <th scope="col">Bairro</th>
                  <th scope="col">Disponibilidade</th>
                  <th scope="col">Locomoção</th>
                  <th scope="col" className="diaristas-col-acoes">Ações</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {lista.map((d) => {
                  const status = statusDiarista(d);
                  const cor = status === "Disponível" ? "lime" : status === "Bloqueada" ? "vermelho" : "pink";
                  const whatsapp = telefoneValido(d.telefone)
                    ? `https://web.whatsapp.com/send?phone=55${telefoneNacional(d.telefone)}`
                    : null;
                  const mensagem = "Olá, sou supervisor da Direct Promoções e estou entrando em contato com você para salvar o meu contato e receber as oportunidades de diárias que acontecem conosco";
                  return (
                    <tr key={d.id} role="row">
                      <td role="cell" className="diarista-cel-nome">
                        <strong>{d.nome}</strong>
                      </td>
                      <td role="cell" className="nowrap diarista-cel-cpf" data-rotulo="CPF">
                        <div className="diarista-cpf">
                          <span>{d.cpf || "—"}</span>
                          {d.cpf?.trim() && (
                            <button type="button" className="link diarista-copiar" onClick={() => void copiarIdentificacao(d)} title="Copiar nome e CPF" aria-label={`Copiar nome e CPF de ${d.nome}`}>
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="8" y="8" width="12" height="12" rx="2" />
                                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                              </svg>
                              Copiar
                            </button>
                          )}
                        </div>
                      </td>
                      <td role="cell" className="nowrap diarista-cel-telefone" data-rotulo="Telefone">{whatsapp ? formataTelefone(d.telefone) : d.telefone || "—"}</td>
                      <td role="cell" className="nowrap diarista-cel-status"><span className={`selo ${cor} selo-pequeno`}>{status}</span></td>
                      <td role="cell" className="diarista-cel-whatsapp">
                        {whatsapp ? (
                          <div className="atalhos-whatsapp">
                            <a className="atalho-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer" title="Abrir conversa sem mensagem" aria-label={`Abrir conversa com ${d.nome} no WhatsApp`}>
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M20 11.5a8 8 0 0 1-8 8 8 8 0 0 1-3.6-.9L4 20l1.4-4.4A8 8 0 1 1 20 11.5Z" />
                                <path d="M9 11.5h6" />
                              </svg>
                            </a>
                            <a className="atalho-whatsapp atalho-whatsapp-mensagem" href={`${whatsapp}&text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer" title="Abrir conversa com mensagem pronta" aria-label={`Abrir mensagem pronta para ${d.nome} no WhatsApp`}>
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="m21 3-7 18-3.5-7.5L3 10l18-7ZM21 3 10.5 13.5" />
                              </svg>
                            </a>
                          </div>
                        ) : "—"}
                      </td>
                      <td role="cell" className="diarista-cel-bairro" data-rotulo="Bairro">{d.bairro || "—"}</td>
                      <td role="cell" className="diarista-cel-turnos" data-rotulo="Turnos">{resumoDisponibilidade(d)}</td>
                      <td role="cell" className="diarista-cel-locomocao" data-rotulo="Locomoção">{resumoLocomocao(d)}</td>
                      <td role="cell" className="diaristas-col-acoes">
                        <div className="diaristas-acoes">
                          <button type="button" className="link" onClick={() => editar(d)}>
                            Editar
                          </button>
                          <button type="button" className="link" onClick={() => alternarBloqueio(d)}>
                            {d.bloqueada ? "Desbloquear" : "Bloquear"}
                          </button>
                          <button type="button" className="link perigo" onClick={() => excluir(d)}>
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {formAberto && (
        <div className="modal-fundo" onClick={fecharForm}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-cadastro-diarista"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-topo">
              <h2 id="titulo-cadastro-diarista">{editandoId ? "Editar diarista" : "Cadastrar diarista"}</h2>
              <button type="button" className="modal-fechar" aria-label="Fechar" onClick={fecharForm}>
                ×
              </button>
            </div>

            <form className="form" onSubmit={salvar} noValidate>
              <CamposDiarista form={form} setForm={setForm} erro={erro} todosSetores={todosSetores} acoesDeSetor={
                <>
                <div className="linha-topo">
                  <span className="rotulo">Em quais setores ela tem experiência</span>
                  <button
                    type="button"
                    className="botao primario mais verde"
                    aria-label="Cadastrar novo setor"
                    onClick={() => setNovoSetor("")}
                  >
                    +
                  </button>
                </div>
                {novoSetor !== null && (
                  <div className="dia-adicionar">
                    <input
                      aria-label="Nome do novo setor"
                      value={novoSetor}
                      onChange={(e) => setNovoSetor(e.target.value)}
                      placeholder="Nome do setor"
                      autoFocus
                    />
                    <button type="button" className="botao primario mini" onClick={adicionarSetor}>
                      Adicionar setor
                    </button>
                    <button type="button" className="botao secundario mini" onClick={() => setNovoSetor(null)}>
                      Cancelar
                    </button>
                  </div>
                )}
                </>
              } />

              {erro && (
                <p className="erro" role="alert" key={erro}>
                  {erro}
                </p>
              )}

              <div className="acoes">
                <button type="button" className="botao secundario" onClick={fecharForm}>
                  Cancelar
                </button>
                <button type="submit" className="botao primario">
                  {editandoId ? "Salvar alterações" : "Cadastrar diarista"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
