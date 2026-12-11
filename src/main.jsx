import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useLocation } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import App from "./App.jsx";
import PortalPublico from "./PortalPublico.jsx";

import "./styles.css";
import "./react-overrides.css";
import "./nielsen-quickfix.css";
import "./omega-visual-v2.css";

registerSW({ immediate: true });

function Entrada() {
  const { pathname } = useLocation();
  return pathname === "/" || pathname === "/solicitar" ? <PortalPublico /> : <App />;
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Entrada />
  </BrowserRouter>
);