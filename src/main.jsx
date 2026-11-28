import React from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "./install";
import App from "./App.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(<App />);
registerSW();
