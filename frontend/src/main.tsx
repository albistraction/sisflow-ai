import { createRoot } from "react-dom/client";
// Fonts ship with the app (no public CDN): IBM Plex Sans for the interface, Plex Mono for codes like SF-142.
import "@fontsource-variable/ibm-plex-sans/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import App from "./App.tsx";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
