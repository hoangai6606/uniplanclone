import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { AppProvider } from "./context/AppContext.jsx";
import { KnowledgeProvider } from "./context/KnowledgeContext.jsx";
import "./styles.css";
import "./v2.css";
import "./theme.css";
import "./mobile/mobile.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppProvider>
      <KnowledgeProvider>
        <App />
      </KnowledgeProvider>
    </AppProvider>
  </React.StrictMode>
);
