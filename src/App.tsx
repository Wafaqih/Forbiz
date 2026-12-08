import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { MaintenanceProvider } from '@/src/components/MaintenanceGuard';
import { ThemeProvider } from '@/src/contexts/ThemeContext';
import { AboutPage } from '@/src/features/about/AboutPage';
import { AccountPage } from '@/src/features/account/AccountPage';
import { InviteAcceptPage } from '@/src/features/account/InviteAcceptPage';
import { PublicProfilePage } from '@/src/features/account/PublicProfilePage';
import { AuthProvider, useAuth } from '@/src/features/auth/AuthContext';
import { DashboardPage } from '@/src/features/dashboard/DashboardPage';
import { FormBuilderPage } from '@/src/features/form-builder/FormBuilderPage';
import { FormPreviewPage } from '@/src/features/form-builder/FormPreviewPage';
import { FormFillPage } from '@/src/features/form-submission/FormFillPage';
import { MyFormsPage } from '@/src/features/forms/MyFormsPage';
import { SubmissionDetailPage } from '@/src/features/forms/SubmissionDetailPage';
import { SubmittedFormsPage } from '@/src/features/forms/SubmittedFormsPage';
import { TemplateBuilderPage } from '@/src/features/forms/TemplateBuilderPage';
import { TemplatePreviewPage } from '@/src/features/forms/TemplatePreviewPage';
import { LiveSheetPage } from '@/src/features/live-sheet/LiveSheetPage';
import { SharedLiveSheetPage } from '@/src/features/live-sheet/SharedLiveSheetPage';
import { SheetsPage } from '@/src/features/live-sheet/SheetsPage';
import { TakeItemLiveSheetPage } from '@/src/features/live-sheet/TakeItemLiveSheetPage';
import { TakeItemEditorPage } from '@/src/features/take-item/TakeItemEditorPage';
import { TakeItemPublicPage } from '@/src/features/take-item/TakeItemPublicPage';
import { TakeItemsPage } from '@/src/features/take-item/TakeItemsPage';
import { FinancePage } from '@/src/features/finance/FinancePage';
import { RecapPage } from '@/src/features/recap/RecapPage';
import { AppLayout } from '@/src/layouts/AppLayout';

function AppRoutes() {
  const { authStatus } = useAuth();

  return (
    <Routes>
      <Route path="/share/:shareToken" element={<SharedLiveSheetPage />} />
      <Route
        path="*"
        element={
          authStatus === 'loading' ? (
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
              <p className="text-sm text-slate-600">Memuat Forbuz...</p>
            </div>
          ) : (
            <Routes>
              <Route path="/f/:formId" element={<FormFillPage />} />
              <Route path="/take/:listId" element={<TakeItemPublicPage />} />
              <Route
                path="*"
                element={
                  <AppLayout>
                    <Routes>
                      <Route path="/" element={<DashboardPage />} />
                      <Route path="/forms" element={<MyFormsPage />} />
                      <Route
                        path="/forms/templates/new"
                        element={<TemplateBuilderPage />}
                      />
                      <Route
                        path="/forms/templates/:templateId/edit"
                        element={<TemplateBuilderPage />}
                      />
                      <Route
                        path="/forms/templates/system/:presetKey/preview"
                        element={<TemplatePreviewPage mode="system" />}
                      />
                      <Route
                        path="/forms/templates/:templateId/preview"
                        element={<TemplatePreviewPage mode="custom" />}
                      />
                      <Route path="/forms/:formId/edit" element={<FormBuilderPage />} />
                      <Route path="/forms/:formId/preview" element={<FormPreviewPage />} />
                      <Route path="/forms/:formId/sheet" element={<LiveSheetPage />} />
                      <Route path="/take-items" element={<TakeItemsPage />} />
                      <Route
                        path="/take-items/:listId/edit"
                        element={<TakeItemEditorPage />}
                      />
                      <Route
                        path="/take-items/:listId/sheet"
                        element={<TakeItemLiveSheetPage />}
                      />
                      <Route path="/sheets" element={<SheetsPage />} />
                      <Route path="/submitted" element={<SubmittedFormsPage />} />
                      <Route
                        path="/submitted/:submissionId"
                        element={<SubmissionDetailPage />}
                      />
                      <Route path="/recap" element={<RecapPage />} />
                      <Route path="/finance" element={<FinancePage />} />
                      <Route path="/account" element={<AccountPage />} />
                      <Route path="/about" element={<AboutPage />} />
                      <Route
                        path="/u/:username"
                        element={<PublicProfilePage />}
                      />
                      <Route
                        path="/invite/:inviteToken"
                        element={<InviteAcceptPage />}
                      />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </AppLayout>
                }
              />
            </Routes>
          )
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <MaintenanceProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </MaintenanceProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
