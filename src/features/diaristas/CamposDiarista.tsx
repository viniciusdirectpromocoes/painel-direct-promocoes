import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Diarista, Regiao, Turno } from "../../core/types";
import { CIDADE_PADRAO, TRANSPORTES, TURNOS, UF_PADRAO, UFS } from "../../core/constants";
import { cepValido, cpfValido, formataCep, formataCpf, formataTelefone, telefoneValido } from "../../core/mascaras";
import { buscarCep } from "../../core/cep";
import { Chips } from "../../components/Chips";

export type Form = Omit<Diarista, "id" | "criadoEm">;

const SITUACOES_TRABALHO: { valor: boolean; rotulo: string }[] = [
  { valor: true, rotulo: "Está trabalhando" },
  { valor: false, rotulo: "Está desempregado" },
];

const REGIOES: { valor: Regiao; rotulo: string }[] = [
  { valor: "qualquer", rotulo: "Qualquer região" },
  { valor: "proximo", rotulo: "Só perto do meu endereço" },
];

export const novoFormularioDiarista = (): Form => ({
  nome: "",
  cpf: "",
  dataNascimento: "",
  telefone: "",
  cep: "",
  logradouro: "",
  numero: "",
  bairro: "",
  cidade: CIDADE_PADRAO,
  uf: UF_PADRAO,
  setores: [],
  trabalhando: false,
  empresaAtual: "",
  bloqueada: false,
  turnos: [],
  transportes: [],
  regiao: "qualquer",
});

export function validarDiarista(f: Form): string {
  if (!f.nome.trim()) return "Informe o nome completo.";
  if (!cpfValido(f.cpf)) return "CPF inválido. Confira os 11 números.";
  if (!telefoneValido(f.telefone)) return "Telefone inválido. Use DDD + número.";
  if (!cepValido(f.cep)) return "Informe um CEP com 8 números.";
  if (!f.numero.trim()) return "Informe o número da casa.";
  if (f.trabalhando && !f.empresaAtual.trim()) return "Informe em qual empresa ela trabalha hoje.";
  return "";
}

type Props = {
  form: Form;
  setForm: Dispatch<SetStateAction<Form>>;
  erro: string;
  todosSetores: string[];
  acoesDeSetor?: ReactNode;
};

export function CamposDiarista({ form, setForm, erro, todosSetores, acoesDeSetor }: Props) {
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [cepAviso, setCepAviso] = useState("");

  // CEP automático: ao digitar 8 números, preenche bairro, rua, cidade e UF.
  useEffect(() => {
    if (!cepValido(form.cep)) return;
    let ativo = true;
    setBuscandoCep(true);
    setCepAviso("");
    buscarCep(form.cep)
      .then((end) => {
        if (!ativo) return;
        if (!end) {
          setCepAviso("CEP não encontrado. Preencha o endereço manualmente.");
          return;
        }
        setForm((f) => ({ ...f, logradouro: end.logradouro, bairro: end.bairro, cidade: end.cidade, uf: end.uf }));
      })
      .catch(() => {
        if (ativo) setCepAviso("Sem conexão para buscar o CEP. Preencha o endereço manualmente.");
      })
      .finally(() => {
        if (ativo) setBuscandoCep(false);
      });
    return () => {
      ativo = false;
    };
  }, [form.cep]);

  function atualizar<K extends keyof Form>(campo: K, valor: Form[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function alternarTurno(turno: Turno) {
    setForm((f) => ({
      ...f,
      turnos: f.turnos.includes(turno) ? f.turnos.filter((t) => t !== turno) : [...f.turnos, turno],
    }));
  }

  return (
    <>
      <fieldset className="secao">
        <legend>Dados pessoais</legend>
        <label className="campo">
          <span>Nome completo *</span>
          <input value={form.nome} onChange={(e) => atualizar("nome", e.target.value)} autoComplete="off" />
        </label>
        <div className="grade-3">
          <label className="campo">
            <span>CPF *</span>
            <input inputMode="numeric" value={form.cpf} onChange={(e) => atualizar("cpf", formataCpf(e.target.value))} placeholder="000.000.000-00" />
          </label>
          <label className="campo">
            <span>Data de nascimento</span>
            <input type="date" value={form.dataNascimento} onChange={(e) => atualizar("dataNascimento", e.target.value)} />
          </label>
          <label className="campo">
            <span>Telefone *</span>
            <input inputMode="tel" value={form.telefone} onChange={(e) => atualizar("telefone", formataTelefone(e.target.value))} placeholder="(85) 90000-0000" />
          </label>
        </div>
      </fieldset>

      <fieldset className="secao">
        <legend>Endereço</legend>
        <div className="grade-3">
          <label className="campo">
            <span>CEP *</span>
            <input inputMode="numeric" value={form.cep} onChange={(e) => atualizar("cep", formataCep(e.target.value))} placeholder="00000-000" />
          </label>
          <label className="campo">
            <span>Bairro</span>
            <input value={form.bairro} onChange={(e) => atualizar("bairro", e.target.value)} />
          </label>
          <label className="campo">
            <span>Número da casa *</span>
            <input
              inputMode="numeric"
              value={form.numero}
              onChange={(e) => atualizar("numero", e.target.value)}
              placeholder="Ex.: 123"
              aria-invalid={!!erro && !form.numero.trim()}
            />
          </label>
          <label className="campo span-3">
            <span>Rua</span>
            <input value={form.logradouro} onChange={(e) => atualizar("logradouro", e.target.value)} />
          </label>
          <label className="campo span-2">
            <span>Cidade</span>
            <input value={form.cidade} onChange={(e) => atualizar("cidade", e.target.value)} />
          </label>
          <label className="campo">
            <span>UF</span>
            <select value={form.uf} onChange={(e) => atualizar("uf", e.target.value)}>
              {UFS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
        </div>
        {buscandoCep && <p className="ajuda">Buscando endereço pelo CEP…</p>}
        {cepAviso && <p className="ajuda aviso-texto">{cepAviso}</p>}
      </fieldset>

      <fieldset className="secao">
        <legend>Experiência</legend>
        {acoesDeSetor}
        <Chips rotulo="Setores com experiência" opcoes={todosSetores} valor={form.setores} onChange={(v) => atualizar("setores", v)} />
      </fieldset>

      <fieldset className="secao">
        <legend>Trabalho atual e situação</legend>
        <div className="segmento" role="radiogroup" aria-label="Situação atual">
          {SITUACOES_TRABALHO.map((o) => (
            <button
              key={o.rotulo}
              type="button"
              role="radio"
              aria-checked={form.trabalhando === o.valor}
              className={`segmento-btn ${form.trabalhando === o.valor ? "ativo entrada" : ""}`}
              onClick={() => atualizar("trabalhando", o.valor)}
            >
              {o.rotulo}
            </button>
          ))}
        </div>
        {form.trabalhando && (
          <label className="campo">
            <span>Qual empresa *</span>
            <input
              value={form.empresaAtual}
              onChange={(e) => atualizar("empresaAtual", e.target.value)}
              placeholder="Nome da empresa"
              aria-invalid={!!erro && !form.empresaAtual.trim()}
            />
          </label>
        )}
      </fieldset>

      <fieldset className="secao">
        <legend>Disponibilidade</legend>
        <div className="chips" role="group" aria-label="Turnos disponíveis">
          {TURNOS.map((t) => {
            const ativo = form.turnos.includes(t.valor);
            return (
              <button
                key={t.valor}
                type="button"
                aria-pressed={ativo}
                className={`chip ${ativo ? "ativo" : ""}`}
                onClick={() => alternarTurno(t.valor as Turno)}
              >
                {t.rotulo}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="secao">
        <legend>Locomoção</legend>
        <span className="rotulo">Meios de locomoção</span>
        <Chips rotulo="Meios de locomoção" opcoes={TRANSPORTES} valor={form.transportes} onChange={(v) => atualizar("transportes", v)} />
        <span className="rotulo">Onde pode trabalhar</span>
        <div className="segmento" role="radiogroup" aria-label="Região de trabalho">
          {REGIOES.map((o) => (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={form.regiao === o.valor}
              className={`segmento-btn ${form.regiao === o.valor ? "ativo entrada" : ""}`}
              onClick={() => atualizar("regiao", o.valor)}
            >
              {o.rotulo}
            </button>
          ))}
        </div>
      </fieldset>

    </>
  );
}
