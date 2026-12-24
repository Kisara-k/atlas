import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { appearance } from "./app/appearance";
import { followLook } from "./app/sessions";
import "./design/app.css";
import { installTips } from "./design/tips";
import { AppearanceProvider } from "./theme-kit/ui/AppearanceProvider";

installTips();
followLook();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppearanceProvider appearance={appearance}>
      <App />
    </AppearanceProvider>
  </React.StrictMode>,
);
