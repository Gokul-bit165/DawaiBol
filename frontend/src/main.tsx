import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./components/feedback";
import { Shell } from "./components/shell";
import { buttonClass, EmptyState } from "./components/ui";
import CallPage from "./features/call/CallPage";
import DashboardPage from "./features/dashboard/DashboardPage";
import PrescriptionPage from "./features/prescription/PrescriptionPage";
import ReportPage from "./features/report/ReportPage";
import TestLabPage from "./features/testlab/TestLabPage";
import { I18nProvider, useI18n } from "./i18n";
import "./index.css";

function NotFound() {
  const { t } = useI18n();
  return (
    <EmptyState action={<Link to="/" className={buttonClass()}>{t("goHome")}</Link>}>
      {t("notFound")}
    </EmptyState>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <ToastProvider>
        <BrowserRouter>
          <Shell>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/call" element={<CallPage />} />
              <Route path="/prescription" element={<PrescriptionPage />} />
              <Route path="/report" element={<ReportPage />} />
              <Route path="/testlab" element={<TestLabPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Shell>
        </BrowserRouter>
      </ToastProvider>
    </I18nProvider>
  </StrictMode>,
);
