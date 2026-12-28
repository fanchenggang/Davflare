import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { localeReady } from "./app/strings";

const root = ReactDOM.createRoot(document.getElementById("root"));
localeReady.catch(() => undefined).then(() => root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
));
