import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "./style.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";

// No StrictMode: it repeats every load in development, and the request list would show each one twice.
createRoot(document.getElementById("root")!).render(<App />);
