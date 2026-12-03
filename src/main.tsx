import { StrictMode, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Autocadastro, prefixoAutocadastro } from "./features/diaristas/Autocadastro";
import "@fontsource/lato/300.css";
import "@fontsource/lato/400.css";
import "@fontsource/lato/700.css";
import "@fontsource/lato/900.css";
import "./styles/index.css";
import "./styles/forms.css";

function observarRota(atualizar: () => void) {
  window.addEventListener("hashchange", atualizar);
  return () => window.removeEventListener("hashchange", atualizar);
}

function Raiz() {
  const rota = useSyncExternalStore(observarRota, () => window.location.hash);
  if (rota.startsWith(prefixoAutocadastro)) {
    const token = rota.slice(prefixoAutocadastro.length);
    return <Autocadastro key={token} token={token} />;
  }
  return <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);
