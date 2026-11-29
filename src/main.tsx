import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { installMogBridge } from "@/lib/httpBridge";

const root = createRoot(document.getElementById("root")!);

async function boot() {
  // Installed Windows build serves this UI from 127.0.0.1 and exposes a
  // token-authenticated local service. Render has no loopback bridge, so it
  // stays in an honest browser-only mode.
  try {
    await Promise.race([
      installMogBridge(),
      new Promise((resolve) => window.setTimeout(resolve, 1800)),
    ]);
  } catch {
    /* browser-only mode */
  }
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void boot();
