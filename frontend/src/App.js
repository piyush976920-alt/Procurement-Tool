import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { RoleProvider, useRole } from "@/lib/RoleContext";
import RoleSelect from "@/pages/RoleSelect";
import AppShell from "@/components/AppShell";
import Dashboard from "@/pages/Dashboard";
import ItemsPage from "@/pages/ItemsPage";
import VendorsPage from "@/pages/VendorsPage";
import { MRListPage, MRFormPage, MRDetailPage } from "@/pages/MRPages";
import { PRListPage, PRFormPage, PRDetailPage } from "@/pages/PRPages";
import { RFQListPage, RFQFormPage, RFQDetailPage } from "@/pages/RFQPages";
import { POListPage, POFormPage, PODetailPage } from "@/pages/POPages";
import { GRNListPage, GRNFormPage } from "@/pages/GRNPages";
import ReportsPage from "@/pages/ReportsPage";
import ApprovalMatrixPage from "@/pages/ApprovalMatrixPage";
import BudgetsPage from "@/pages/BudgetsPage";
import { InvoiceListPage, InvoiceFormPage, InvoiceDetailPage } from "@/pages/InvoicePages";
import VendorPortalPage from "@/pages/VendorPortalPage";
import AuditLogPage from "@/pages/AuditLogPage";
import EmailTemplatesPage from "@/pages/EmailTemplatesPage";

const Protected = ({ children }) => {
  const { role } = useRole();
  if (!role) return <Navigate to="/" replace />;
  return children;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RoleSelect />} />
      <Route path="/vendor-portal" element={<VendorPortalPage />} />
      <Route element={<Protected><AppShell /></Protected>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/items" element={<ItemsPage />} />
        <Route path="/vendors" element={<VendorsPage />} />
        <Route path="/mr" element={<MRListPage />} />
        <Route path="/mr/new" element={<MRFormPage />} />
        <Route path="/mr/:id" element={<MRDetailPage />} />
        <Route path="/pr" element={<PRListPage />} />
        <Route path="/pr/new" element={<PRFormPage />} />
        <Route path="/pr/:id" element={<PRDetailPage />} />
        <Route path="/rfq" element={<RFQListPage />} />
        <Route path="/rfq/new" element={<RFQFormPage />} />
        <Route path="/rfq/:id" element={<RFQDetailPage />} />
        <Route path="/po" element={<POListPage />} />
        <Route path="/po/new" element={<POFormPage />} />
        <Route path="/po/:id" element={<PODetailPage />} />
        <Route path="/grn" element={<GRNListPage />} />
        <Route path="/grn/new" element={<GRNFormPage />} />
        <Route path="/invoices" element={<InvoiceListPage />} />
        <Route path="/invoices/new" element={<InvoiceFormPage />} />
        <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
        <Route path="/budgets" element={<BudgetsPage />} />
        <Route path="/approval-matrix" element={<ApprovalMatrixPage />} />
        <Route path="/email-templates" element={<EmailTemplatesPage />} />
        <Route path="/audit-log" element={<AuditLogPage />} />
        <Route path="/reports" element={<ReportsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <RoleProvider>
          <AppRoutes />
        </RoleProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
