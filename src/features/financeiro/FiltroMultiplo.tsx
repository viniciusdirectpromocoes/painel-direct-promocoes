type Opcao = { valor: string; rotulo: string };

type Props = {
  titulo: string;
  opcoes: Opcao[];
  selecionados: string[];
  onChange: (selecionados: string[]) => void;
};

export function FiltroMultiplo({ titulo, opcoes, selecionados, onChange }: Props) {
  return (
    <details className="financeiro-filtro-multiplo">
      <summary>{titulo}{selecionados.length > 0 ? ` (${selecionados.length})` : ""}</summary>
      <div className="financeiro-filtro-opcoes">
        {opcoes.length === 0 && <p className="muted">Nenhuma opção disponível.</p>}
        {opcoes.map(({ valor, rotulo }) => {
          const marcado = selecionados.includes(valor);
          return (
            <label key={valor}>
              <input type="checkbox" checked={marcado} onChange={() => onChange(
                marcado ? selecionados.filter((item) => item !== valor) : [...selecionados, valor],
              )} />
              {rotulo}
            </label>
          );
        })}
      </div>
    </details>
  );
}
