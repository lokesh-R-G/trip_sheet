import React, { useState } from 'react';
import { FleetStoreProvider } from './services/store';
import { AuthProvider } from './features/auth/AuthProvider';
import { useAuth } from './features/auth/useAuth';
import { LoginView } from './features/auth/LoginView';
import { ChangePasswordView } from './features/auth/ChangePasswordView';
import { ActivateAccountView } from './features/auth/ActivateAccountView';
import { ForgotPasswordView } from './features/auth/ForgotPasswordView';
import { Sidebar, PageId } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardView } from './features/dashboard/DashboardView';
import { DriverListView } from './features/drivers/DriverListView';
import { AttendanceMainView } from './features/attendance/AttendanceMainView';
import { SalaryStructureView } from './features/salary-structures/SalaryStructureView';
import { AdvanceListView } from './features/advances/AdvanceListView';
import { VehicleReferenceView } from './features/vehicles/VehicleReferenceView';
import { FuelTopUpListView } from './features/fuel-topups/FuelTopUpListView';
import { TripListView } from './features/trips/TripListView';
import { TripExpenseApprovalView } from './features/expenses/TripExpenseApprovalView';
import { SettlementListView } from './features/settlements/SettlementListView';
import { FuelDeductionsView } from './features/fuel-deductions/FuelDeductionsView';
import { BenchmarkListView } from './features/mileage-benchmarks/BenchmarkListView';
import { PayrollView } from './features/payroll/PayrollView';
import { PayslipView } from './features/payslips/PayslipView';
import { TLCMIntegrationView } from './features/integrations/TLCMIntegrationView';
import { IntegrationLogsView } from './features/integrations/IntegrationLogsView';
import { UsersPermissionsView } from './features/settings/UsersPermissionsView';
import { RolesManagementView } from './features/settings/RolesManagementView';
import { SecuritySettingsView } from './features/settings/SecuritySettingsView';
import { ActiveSessionsView } from './features/settings/ActiveSessionsView';
import { AuditLogView } from './features/audit/AuditLogView';
import { SettingsView } from './features/settings/SettingsView';
import { AccessDeniedView } from './features/auth/AccessDeniedView';
import { canAccessPage, PAGE_PERMISSIONS } from './features/auth/routePermissions';

function FleetAppContent() {
  const [currentPage, setCurrentPage] = useState<PageId>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const { authzLoaded, hasAnyPermission } = useAuth();

  const renderContent = () => {
    if (authzLoaded && !canAccessPage(currentPage, hasAnyPermission)) {
      return (
        <AccessDeniedView
          requiredPermissions={PAGE_PERMISSIONS[currentPage]}
          onBack={() => setCurrentPage('dashboard')}
        />
      );
    }

    switch (currentPage) {
      case 'dashboard':
        return <DashboardView onNavigate={setCurrentPage} />;
      case 'drivers':
        return <DriverListView />;
      case 'driver-attendance':
        return <AttendanceMainView />;
      case 'salary-structures':
        return <SalaryStructureView />;
      case 'advances':
        return <AdvanceListView />;
      case 'vehicles':
        return <VehicleReferenceView />;
      case 'fuel-topups':
        return <FuelTopUpListView />;
      case 'trips':
        return <TripListView />;
      case 'expenses':
        return <TripExpenseApprovalView />;
      case 'settlements':
        return <SettlementListView />;
      case 'fuel-deductions':
        return <FuelDeductionsView />;
      case 'benchmarks':
        return <BenchmarkListView />;
      case 'payroll-dashboard':
      case 'monthly-payroll':
        return <PayrollView onNavigate={setCurrentPage} />;
      case 'payslips':
        return <PayslipView />;
      case 'tlcm-integration':
        return <TLCMIntegrationView />;
      case 'integration-logs':
        return <IntegrationLogsView />;
      case 'users-permissions':
        return <UsersPermissionsView />;
      case 'roles-management':
        return <RolesManagementView />;
      case 'security-settings':
        return <SecuritySettingsView />;
      case 'active-sessions':
        return <ActiveSessionsView />;
      case 'audit-logs':
        return <AuditLogView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={setCurrentPage} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1F2937] flex flex-col font-sans antialiased selection:bg-emerald-100 selection:text-emerald-900">
      {/* Persistent Left Sidebar */}
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />

      {/* Top Header */}
      <Header
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        isSidebarCollapsed={isSidebarCollapsed}
      />

      {/* Main Content Area */}
      <main
        className={`flex-1 transition-all duration-200 mt-16 p-6 ${
          isSidebarCollapsed ? 'ml-18' : 'ml-64'
        }`}
      >
        <div className="max-w-[1600px] mx-auto pb-12">
          {renderContent()}
        </div>
      </main>
    </div>
  );
}

function SessionWarningBanner() {
  const { warningState, continueSession, logout } = useAuth();
  if (!warningState.active) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-white border-2 border-amber-400 rounded-xl shadow-lg p-4 text-xs space-y-2.5">
      <div className="font-bold text-amber-900">
        Session Expiring in {warningState.secondsRemaining}s
      </div>
      <p className="text-gray-600">
        {warningState.cause === 'absolute'
          ? 'Your maximum session lifetime is ending soon. Save your work and sign in again.'
          : 'Your session is about to expire due to inactivity.'}
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={logout}
          className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50 cursor-pointer"
        >
          Sign Out
        </button>
        {warningState.cause === 'idle' && (
          <button
            type="button"
            onClick={continueSession}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            Continue Session
          </button>
        )}
      </div>
    </div>
  );
}

function AuthenticatedAppGate() {
  const { status } = useAuth();
  const [unauthView, setUnauthView] = useState<'login' | 'activate' | 'forgot'>('login');

  if (status === 'initializing' || status === 'logging_out') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-xs text-gray-500 font-sans">
        Verifying session...
      </div>
    );
  }

  if (status === 'must_change_password') {
    return <ChangePasswordView />;
  }

  if (status !== 'authenticated') {
    if (unauthView === 'activate') {
      return <ActivateAccountView onBackToLogin={() => setUnauthView('login')} />;
    }
    if (unauthView === 'forgot') {
      return <ForgotPasswordView onBackToLogin={() => setUnauthView('login')} />;
    }
    return (
      <LoginView
        onNavigateActivate={() => setUnauthView('activate')}
        onNavigateForgotPassword={() => setUnauthView('forgot')}
      />
    );
  }

  return (
    <FleetStoreProvider>
      <FleetAppContent />
      <SessionWarningBanner />
    </FleetStoreProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthenticatedAppGate />
    </AuthProvider>
  );
}
