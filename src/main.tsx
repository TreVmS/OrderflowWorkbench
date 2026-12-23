import {createRoot} from "react-dom/client";
import {LocaleProvider} from "./i18n/LocaleProvider";
import {Workbench} from "./offline/Workbench";
import "./offline/workbench.css";
createRoot(document.getElementById("root")!).render(<LocaleProvider><Workbench/></LocaleProvider>);
