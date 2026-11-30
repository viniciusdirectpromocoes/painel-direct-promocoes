import { useEffect, useRef, useState, type FormEvent } from "react";
import { copiarTexto } from "../../core/clipboard";
import { CamposJornada } from "../../components/CamposJornada";
import { FiltroMultiplo } from "../../components/FiltroMultiplo";
import { dataCurta, moeda, uid } from "../../core/format";
import { redesDasLojas } from "../../core/redes";
import { calcularHoraFim, chaveSetor, setorPadraoDoPedido, setoresDoPedido, tarifaDaOperacao } from "../../core/operacao";
import { upsert } from "../../core/store";
import type { Dados, Loja, Pedido, SetDados } from "../../core/types";
import { CalendarioPedido } from "./CalendarioPedido";

type Props = { dados: Dados; setDados: SetDados; notificar: (texto: string) => void };
type Form = {
  id?: string;
  lojaId: string;
  setor: string;
  datas: string[];
  horaInicio: string;
  horaFim?: string;
  diaristaId: string;
  quantidadeDiaristas: number;
};

const vazio: Form = { lojaId: "", setor: "", datas: [], horaInicio: "", diaristaId: "", quantidadeDiaristas: 1 };

function datasDoPedido(pedido: Pedido): string[] {
  if (pedido.datas) return pedido.datas;
  // Pedidos da primeira versão guardavam apenas o início e o fim.
  const dia = new Date(`${pedido.inicio}T00:00:00Z`);
  const fim = new Date(`${pedido.fim}T00:00:00Z`);
  const datas: string[] = [];
  while (dia <= fim) {
    datas.push(dia.toISOString().slice(0, 10));
    dia.setUTCDate(dia.getUTCDate() + 1);
  }
  return datas;
}

const rotuloDiarias = (total: number) => `${total} ${total === 1 ? "diária" : "diárias"}`;

function horarioPedido(pedido: Pedido) {
  const { horaInicio, horaFim } = pedido;
  if (!horaInicio || !horaFim) return "Horário não informado";
  return `${horaInicio} às ${horaFim}${horaFim < horaInicio ? " do dia seguinte" : ""}`;
}

export function Pedidos({ dados, setDados, notificar }: Props) {
  const [form, setForm] = useState<Form | null>(null);
  const [erro, setErro] = useState("");
  const [novoSetor, setNovoSetor] = useState<string | null>(null);
  const [erroSetor, setErroSetor] = useState("");
  const [redesSelecionadas, setRedesSelecionadas] = useState<string[]>([]);
  const [lojasSelecionadas, setLojasSelecionadas] = useState<string[]>([]);
  const [pedidosSelecionados, setPedidosSelecionados] = useState<string[]>([]);
  const tituloForm = useRef<HTMLHeadingElement>(null);
  const tituloFormId = form ? form.id ?? "novo" : null;
  const setores = setoresDoPedido(dados.setoresPedidosExtras);
  const lojas = [...dados.lojas].sort((a, b) => a.rede.localeCompare(b.rede) || a.nome.localeCompare(b.nome));
  const diaristas = [...dados.diaristas].sort((a, b) => a.nome.localeCompare(b.nome));
  const lojasPorId = new Map(lojas.map((loja) => [loja.id, loja]));
  const diaristasPorId = new Map(diaristas.map((diarista) => [diarista.id, diarista]));
  const gruposLojas = new Map<string, Loja[]>();
  for (const loja of lojas) {
    const grupo = gruposLojas.get(loja.rede) ?? [];
    grupo.push(loja);
    gruposLojas.set(loja.rede, grupo);
  }
  const lojaSelecionada = form && lojasPorId.get(form.lojaId);
  const tarifa = lojaSelecionada ? tarifaDaOperacao(dados, lojaSelecionada.rede, form?.setor ?? "") : undefined;
  const redes = redesDasLojas(lojas);
  const cores = new Map(redes.map(({ nome, cor }) => [nome, cor]));
  const lojasDoFiltro = lojas.filter((loja) => !redesSelecionadas.length || redesSelecionadas.includes(loja.rede.trim()));
  const pedidosDoFiltro = dados.pedidos.map((pedido) => {
    const loja = lojasPorId.get(pedido.lojaId);
    const datas = datasDoPedido(pedido);
    return { pedido, loja, datas, rede: loja?.rede.trim() ?? "", diarias: datas.length * (pedido.quantidadeDiaristas ?? 1) };
  }).filter(({ pedido, rede }) =>
    (!redesSelecionadas.length || redesSelecionadas.includes(rede)) &&
    (!lojasSelecionadas.length || lojasSelecionadas.includes(pedido.lojaId)),
  );
  const nomesDasRedes = redesSelecionadas.length ? redesSelecionadas : redes.map(({ nome }) => nome);
  const gruposPedidos = [...nomesDasRedes, ""].map((rede) => {
    const itens = pedidosDoFiltro.filter((item) => item.rede === rede &&
      (!pedidosSelecionados.length || pedidosSelecionados.includes(item.pedido.id)),
    ).sort((a, b) => b.diarias - a.diarias);
    return { rede, itens, diarias: itens.reduce((total, item) => total + item.diarias, 0) };
  }).filter(({ itens }) => itens.length > 0);
  const totalDiarias = gruposPedidos.reduce((total, grupo) => total + grupo.diarias, 0);

  useEffect(() => {
    if (tituloFormId) tituloForm.current?.focus();
  }, [tituloFormId]);

  function abrirCadastro() {
    setErro("");
    setNovoSetor(null);
    setErroSetor("");
    setForm(vazio);
  }

  function atualizar<K extends keyof Form>(campo: K, valor: Form[K]) {
    setErro("");
    setForm((atual) => atual && { ...atual, [campo]: valor });
  }

  function editar(pedido: Pedido) {
    setErro("");
    setNovoSetor(null);
    setErroSetor("");
    setForm({
      id: pedido.id,
      lojaId: pedido.lojaId,
      setor: setorPadraoDoPedido(pedido.setor, setores),
      datas: datasDoPedido(pedido),
      horaInicio: pedido.horaInicio ?? "",
      horaFim: pedido.horaFim,
      diaristaId: pedido.diaristaId ?? "",
      quantidadeDiaristas: pedido.quantidadeDiaristas ?? 1,
    });
  }

  function adicionarSetor() {
    const setor = (novoSetor ?? "").trim().replace(/\s+/g, " ");
    if (!setor) {
      setErroSetor("Informe o nome do setor.");
      return;
    }
    const existente = setorPadraoDoPedido(setor, setores);
    if (!existente) {
      setDados((atual) => ({
        ...atual,
        setoresPedidosExtras: atual.setoresPedidosExtras.some((item) => chaveSetor(item) === chaveSetor(setor))
          ? atual.setoresPedidosExtras
          : [...atual.setoresPedidosExtras, setor],
      }));
      notificar("Setor adicionado");
    }
    atualizar("setor", existente || setor);
    setNovoSetor(null);
    setErroSetor("");
  }

  function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!form) return;
    if (!lojasPorId.has(form.lojaId)) {
      setErro(lojas.length ? "Selecione uma loja." : "Cadastre uma loja antes de registrar um pedido.");
      return;
    }
    if (!form.setor) {
      setErro("Selecione um setor.");
      return;
    }
    const horaFim = form.horaFim || calcularHoraFim(form.horaInicio);
    if (!horaFim) {
      setErro("Informe o horário de início.");
      return;
    }
    if (!form.datas.length) {
      setErro("Selecione ao menos uma data no calendário.");
      return;
    }
    if (!Number.isInteger(form.quantidadeDiaristas) || form.quantidadeDiaristas < 1 || form.quantidadeDiaristas > 99) {
      setErro("Informe de 1 a 99 diaristas.");
      return;
    }
    const pedido: Pedido = {
      ...dados.pedidos.find((item) => item.id === form.id),
      id: form.id ?? uid(),
      lojaId: form.lojaId,
      setor: form.setor,
      datas: form.datas,
      inicio: form.datas[0],
      fim: form.datas[form.datas.length - 1],
      horaInicio: form.horaInicio,
      horaFim,
      diaristaId: diaristasPorId.has(form.diaristaId) ? form.diaristaId : undefined,
      quantidadeDiaristas: form.quantidadeDiaristas,
    };
    setDados((atual) => ({ ...atual, pedidos: upsert(atual.pedidos, pedido) }));
    setForm(null);
    notificar(form.id ? "Pedido atualizado" : "Pedido registrado");
  }

  async function copiar(pedido: Pedido) {
    const loja = lojasPorId.get(pedido.lojaId);
    const diarista = pedido.diaristaId && diaristasPorId.get(pedido.diaristaId);
    const datas = datasDoPedido(pedido);
    const texto = [
      loja ? `Loja: ${loja.rede} · ${loja.nome}` : "Loja não cadastrada",
      loja?.endereco && `Endereço: ${loja.endereco}`,
      `Setor: ${setorPadraoDoPedido(pedido.setor, setores) || pedido.setor}`,
      `Horário: ${horarioPedido(pedido)}`,
      `Datas: ${datas.map(dataCurta).join(", ")}`,
      rotuloDiarias(datas.length * (pedido.quantidadeDiaristas ?? 1)),
      `Diaristas por dia: ${pedido.quantidadeDiaristas ?? 1}`,
      diarista ? `Diarista: ${diarista.nome}` : "Diarista a definir",
    ].filter(Boolean).join("\n");
    notificar(await copiarTexto(texto) ? "Pedido copiado" : "Não foi possível copiar o pedido.");
  }

  async function copiarPedidos() {
    const blocos = gruposPedidos.map(({ rede, itens, diarias }) => {
      const nomeRede = rede || "Sem rede";
      const linhas = itens.map(({ pedido, loja, datas, diarias }) => {
        const setor = setorPadraoDoPedido(pedido.setor, setores) || pedido.setor;
        const diarista = pedido.diaristaId && diaristasPorId.get(pedido.diaristaId);
        const dias = datas.length ? datas.map(dataCurta).join(", ") : "Datas não informadas";
        return `• ${[loja?.nome || "Loja não cadastrada", setor, horarioPedido(pedido), dias, rotuloDiarias(diarias), diarista ? diarista.nome : "Diarista a definir"].filter(Boolean).join(" · ")}`;
      });
      return [`🏪 *${nomeRede}*`, ...linhas, `📋 *Total ${nomeRede}: ${rotuloDiarias(diarias)}*`].join("\n");
    });
    const texto = [...blocos, `🧾 *Total de todas as redes: ${rotuloDiarias(totalDiarias)}*`].join("\n\n");
    notificar(await copiarTexto(texto) ? "Pedidos copiados" : "Não foi possível copiar os pedidos.");
  }

  function excluir(pedido: Pedido) {
    if (!window.confirm("Excluir este pedido? Essa ação não pode ser desfeita.")) return;
    setDados((atual) => ({ ...atual, pedidos: atual.pedidos.filter(({ id }) => id !== pedido.id) }));
    setPedidosSelecionados((atuais) => atuais.filter((id) => id !== pedido.id));
    if (form?.id === pedido.id) setForm(null);
    notificar("Pedido excluído");
  }

  return (
    <section>
      <header className="cabeca rise">
        <h1>Pedidos</h1>
        <p className="muted">Registre as solicitações de diárias por loja e setor.</p>
      </header>

      <section className="painel rise">
        <div className="painel-topo">
          <h2>Pedidos registrados</h2>
          {!form && (
            <button type="button" className="botao primario mini pedido-registrar" onClick={abrirCadastro}>
              + Registrar pedido
            </button>
          )}
        </div>

        {form && (
          <form className="secao pedido-form" onSubmit={salvar} aria-labelledby="titulo-pedido" noValidate>
            <h3 id="titulo-pedido" ref={tituloForm} tabIndex={-1}>{form.id ? "Editar pedido" : "Novo pedido"}</h3>
            {lojas.length === 0 && <p className="muted">Cadastre uma loja antes de registrar um pedido.</p>}
            <div className="pedido-form-grade">
              <CalendarioPedido key={tituloFormId} datas={form.datas} onChange={(datas) => atualizar("datas", datas)} />
              <div className="pedido-form-campos">
                <label className="campo">
                  <span>Loja</span>
                  <select value={form.lojaId} onChange={(e) => atualizar("lojaId", e.target.value)} required>
                    <option value="">Selecione uma loja</option>
                    {[...gruposLojas].map(([rede, grupo]) => (
                      <optgroup key={rede} label={rede}>
                        {grupo.map((loja) => <option key={loja.id} value={loja.id}>{loja.rede} · {loja.nome}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="campo">
                  <span>Setor</span>
                  <select value={form.setor} onChange={(e) => atualizar("setor", e.target.value)} required>
                    <option value="">Selecione um setor</option>
                    {setores.map((setor) => <option key={setor}>{setor}</option>)}
                  </select>
                </label>
                {novoSetor === null ? (
                  <button type="button" className="link pedido-novo-setor" onClick={() => setNovoSetor("")}>+ Novo setor</button>
                ) : (
                  <div className="pedido-setor-extra">
                    <label className="campo">
                      <span>Nome do novo setor</span>
                      <input value={novoSetor} maxLength={64} onChange={(evento) => {
                        setNovoSetor(evento.target.value);
                        setErroSetor("");
                      }} onKeyDown={(evento) => {
                        if (evento.key !== "Enter") return;
                        evento.preventDefault();
                        adicionarSetor();
                      }} />
                    </label>
                    {erroSetor && <p role="alert" className="aviso-texto">{erroSetor}</p>}
                    <div className="pedido-botoes">
                      <button type="button" className="link" onClick={() => {
                        setNovoSetor(null);
                        setErroSetor("");
                      }}>Cancelar novo setor</button>
                      <button type="button" className="botao primario mini" onClick={adicionarSetor}>Adicionar setor</button>
                    </div>
                  </div>
                )}
                <CamposJornada inicio={form.horaInicio} fimInformado={form.horaFim} atualizar={(inicio) => setForm({ ...form, horaInicio: inicio, horaFim: undefined })} />
                <label className="campo">
                  <span>Diaristas por dia</span>
                  <input type="number" min="1" max="99" value={form.quantidadeDiaristas || ""} onChange={(e) => atualizar("quantidadeDiaristas", Number(e.target.value))} />
                </label>
                <label className="campo">
                  <span>Diarista (opcional)</span>
                  <select value={form.diaristaId} onChange={(e) => atualizar("diaristaId", e.target.value)}>
                    <option value="">A definir</option>
                    {diaristas.map((diarista) => (
                      <option key={diarista.id} value={diarista.id}>{diarista.nome}{diarista.bloqueada ? " (bloqueado)" : ""}</option>
                    ))}
                  </select>
                </label>
                {tarifa && (tarifa.recebe != null || tarifa.paga != null) && (
                  <p className="pedido-referencia muted">
                    Referência por diária
                    {tarifa.recebe != null && ` · A receber ${moeda(tarifa.recebe / 100)}`}
                    {tarifa.paga != null && ` · Repasse ${moeda(tarifa.paga / 100)}`}
                  </p>
                )}
              </div>
            </div>
            {erro && <p role="alert" className="aviso-texto">{erro}</p>}
            <div className="pedido-botoes">
              <button type="button" className="botao secundario" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className="botao primario">Salvar pedido</button>
            </div>
          </form>
        )}

        {dados.pedidos.length > 0 && (
          <div className="pedidos-filtros" aria-label="Filtros de pedidos">
            <FiltroMultiplo titulo="Redes" opcoes={redes.map(({ nome }) => ({ valor: nome, rotulo: nome }))} selecionados={redesSelecionadas} onChange={(selecionadas) => {
              setRedesSelecionadas(selecionadas);
              setLojasSelecionadas((ids) => ids.filter((id) => !selecionadas.length || selecionadas.includes(lojasPorId.get(id)?.rede.trim() ?? "")));
              setPedidosSelecionados([]);
            }} />
            <FiltroMultiplo titulo="Lojas" opcoes={lojasDoFiltro.map((loja) => ({ valor: loja.id, rotulo: `${loja.rede} · ${loja.nome}` }))} selecionados={lojasSelecionadas} onChange={(ids) => {
              setLojasSelecionadas(ids);
              setPedidosSelecionados([]);
            }} />
            <FiltroMultiplo titulo="Pedidos" opcoes={pedidosDoFiltro.map(({ pedido, loja, datas }) => ({
              valor: pedido.id,
              rotulo: [loja?.rede, loja?.nome || "Loja não cadastrada", pedido.setor, datas[0] && dataCurta(datas[0]), pedido.horaInicio].filter(Boolean).join(" · "),
            }))} selecionados={pedidosSelecionados} onChange={setPedidosSelecionados} />
            <div className="financeiro-filtros-acoes">
              <span className="financeiro-pendencias-total">Total exibido <strong>{rotuloDiarias(totalDiarias)}</strong></span>
              {(redesSelecionadas.length > 0 || lojasSelecionadas.length > 0 || pedidosSelecionados.length > 0) && (
                <button type="button" className="link" onClick={() => {
                  setRedesSelecionadas([]);
                  setLojasSelecionadas([]);
                  setPedidosSelecionados([]);
                }}>Limpar filtros</button>
              )}
              <button type="button" className="botao primario mini" onClick={copiarPedidos} disabled={gruposPedidos.length === 0}>Copiar pedidos</button>
            </div>
          </div>
        )}

        {dados.pedidos.length === 0 ? (
          <p className="vazio">Nenhum pedido registrado.</p>
        ) : gruposPedidos.length === 0 ? (
          <p className="vazio">Nenhum pedido com esses filtros.</p>
        ) : gruposPedidos.map(({ rede, itens, diarias }) => (
          <section className="financeiro-pendencias-rede" key={rede}>
            <header className="financeiro-pendencias-subtotal" data-cor-rede={cores.get(rede)}>
              <h3>{rede || "Sem rede"}</h3>
              <span><strong>{rotuloDiarias(diarias)}</strong></span>
            </header>
          <ul className="lista">
            {itens.map(({ pedido, loja, datas, diarias }) => {
              const diarista = pedido.diaristaId && diaristasPorId.get(pedido.diaristaId);
              return (
                <li key={pedido.id} className="linha pedido-linha">
                  <div className="linha-texto">
                    <strong>{loja ? `${loja.rede} · ${loja.nome}` : "Loja não cadastrada"}</strong>
                    <span className="muted">{setorPadraoDoPedido(pedido.setor, setores) || pedido.setor} · {horarioPedido(pedido)} · {rotuloDiarias(diarias)}</span>
                    {(pedido.quantidadeDiaristas ?? 1) > 1 && <span className="muted">{pedido.quantidadeDiaristas} diaristas por dia</span>}
                    <span className="muted">{datas.map(dataCurta).join(", ")}</span>
                    <span className="muted">{diarista ? diarista.nome : "Diarista a definir"}</span>
                  </div>
                  <div className="pedido-botoes">
                    <button type="button" className="link" onClick={() => void copiar(pedido)}>Copiar</button>
                    <button type="button" className="link" onClick={() => editar(pedido)}>Editar</button>
                    <button type="button" className="link perigo" onClick={() => excluir(pedido)}>Excluir</button>
                  </div>
                </li>
              );
            })}
          </ul>
          </section>
        ))}
      </section>
    </section>
  );
}
