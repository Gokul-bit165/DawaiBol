import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider } from "./components/feedback";
import { Shell } from "./components/shell";
import { buttonClass, EmptyState } from "./components/ui";
import DashboardPage from "./features/dashboard/DashboardPage";
import PhonePage from "./features/phone/PhonePage";
import PrescriptionPage from "./features/prescription/PrescriptionPage";
import ReportPage from "./features/report/ReportPage";
import SettingsPage from "./features/settings/SettingsPage";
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

/** Old links to the call screen now open the patient's phone. */
function ToPhone() {
  const { search } = useLocation();
  return <Navigate to={`/phone${search}`} replace />;
}

/** Everything except the patient's phone is the caregiver's app. */
function CaregiverApp() {
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/prescription" element={<PrescriptionPage />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="/testlab" element={<TestLabPage />} />
        <Route path="/call" element={<ToPhone />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/phone" element={<PhonePage />} />
            <Route path="*" element={<CaregiverApp />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </I18nProvider>
  </StrictMode>,
);
