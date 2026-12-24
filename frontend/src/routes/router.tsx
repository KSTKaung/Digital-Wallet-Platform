import type { RouteObject } from 'react-router';
import { RedirectSignedIn } from '../auth/RedirectSignedIn';
import { RequireAuth } from '../auth/RequireAuth';
import { RequireRole } from '../auth/RequireRole';
import { CUSTOMER_ROLES, STAFF_ROLES } from '../auth/roles';
import { AuditLogPage } from '../pages/admin/AuditLogPage';
import { CustomerWalletPage } from '../pages/admin/CustomerWalletPage';
import { InvestigationPage } from '../pages/admin/InvestigationPage';
import { InvestigationsPage } from '../pages/admin/InvestigationsPage';
import { KycQueuePage } from '../pages/admin/KycQueuePage';
import { KycReviewPage } from '../pages/admin/KycReviewPage';
import { StaffDashboard } from '../pages/admin/StaffDashboard';
import { TransferReviewPage } from '../pages/admin/TransferReviewPage';
import { TransferReviewQueuePage } from '../pages/admin/TransferReviewQueuePage';
import { ADMIN_ROLES, AUDIT_LOG_ROLES, COMPLIANCE_ROLES } from '../pages/admin/staffNav';
import { KycPage } from '../pages/kyc/KycPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ChangePasswordPage } from '../pages/auth/ChangePasswordPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { PasswordResetPage } from '../pages/auth/PasswordResetPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { VerifyPage } from '../pages/auth/VerifyPage';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import { TransactionsPage } from '../pages/transactions/TransactionsPage';
import { TransferDetailPage } from '../pages/transfer/TransferDetailPage';
import { TransferPage } from '../pages/transfer/TransferPage';
import { TransfersPage } from '../pages/transfer/TransfersPage';
import { MoneyMovementPage } from '../pages/wallet/MoneyMovementPage';
import { MyWalletPage } from '../pages/wallet/MyWalletPage';
import { RootLayout } from './RootLayout';
import { titleHandle } from './routeHandle';

/**
 * The application's route table. App.tsx mounts it in a browser router; tests mount the same
 * table in a memory router. The guards are for the UI only (doc 05 §7.1): the server refuses
 * every call a role may not make.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage />, handle: titleHandle('Home') },
      {
        // Signed-in users go to their home instead (UI only; /login keeps its signed-in view).
        element: <RedirectSignedIn />,
        children: [
          { path: 'register', element: <RegisterPage />, handle: titleHandle('Create account') },
          { path: 'verify', element: <VerifyPage />, handle: titleHandle('Verify your account') },
          {
            path: 'forgot-password',
            element: <PasswordResetPage key="request" start="request" />,
            handle: titleHandle('Forgot password'),
          },
          {
            path: 'reset-password',
            element: <PasswordResetPage key="code" start="code" />,
            handle: titleHandle('Reset password'),
          },
        ],
      },
      { path: 'login', element: <LoginPage />, handle: titleHandle('Sign in') },
      {
        element: <RequireAuth />,
        children: [
          {
            path: 'settings/password',
            element: <ChangePasswordPage />,
            handle: titleHandle('Change password'),
          },
        ],
      },
      {
        element: <RequireRole roles={CUSTOMER_ROLES} />,
        children: [
          { path: 'profile', element: <ProfilePage />, handle: titleHandle('Profile') },
          { path: 'kyc', element: <KycPage />, handle: titleHandle('KYC verification') },
          { path: 'wallet', element: <MyWalletPage />, handle: titleHandle('My Wallet') },
          {
            path: 'deposit',
            element: <MoneyMovementPage key="deposit" kind="deposit" />,
            handle: titleHandle('Deposit'),
          },
          {
            path: 'withdraw',
            element: <MoneyMovementPage key="withdrawal" kind="withdrawal" />,
            handle: titleHandle('Withdrawal'),
          },
          { path: 'transfer', element: <TransferPage />, handle: titleHandle('Transfer') },
          { path: 'transfers', element: <TransfersPage />, handle: titleHandle('Transfers') },
          {
            path: 'transfers/:id',
            element: <TransferDetailPage />,
            handle: titleHandle('Transfer details'),
          },
          {
            path: 'transactions',
            element: <TransactionsPage />,
            handle: titleHandle('Transactions'),
          },
        ],
      },
      {
        // The staff area (doc 05 §7.1); each screen is guarded by the roles that may use it.
        path: 'admin',
        element: <RequireRole roles={STAFF_ROLES} />,
        children: [
          { index: true, element: <StaffDashboard />, handle: titleHandle('Dashboard') },
          {
            element: <RequireRole roles={COMPLIANCE_ROLES} />,
            children: [
              { path: 'kyc', element: <KycQueuePage />, handle: titleHandle('KYC reviews') },
              { path: 'kyc/:id', element: <KycReviewPage />, handle: titleHandle('KYC review') },
              {
                path: 'transfer-reviews',
                element: <TransferReviewQueuePage />,
                handle: titleHandle('Transfer reviews'),
              },
              {
                path: 'transfer-reviews/:transferId',
                element: <TransferReviewPage />,
                handle: titleHandle('Transfer review'),
              },
              {
                path: 'investigations',
                element: <InvestigationsPage />,
                handle: titleHandle('Investigations'),
              },
              {
                path: 'investigations/:investigationId',
                element: <InvestigationPage />,
                handle: titleHandle('Investigation'),
              },
            ],
          },
          {
            element: <RequireRole roles={ADMIN_ROLES} />,
            children: [
              {
                path: 'customers',
                element: <CustomerWalletPage />,
                handle: titleHandle('Wallet management'),
              },
            ],
          },
          {
            element: <RequireRole roles={AUDIT_LOG_ROLES} />,
            children: [
              {
                path: 'audit-log',
                element: <AuditLogPage />,
                handle: titleHandle('Audit log'),
              },
            ],
          },
          { path: '*', element: <NotFoundPage />, handle: titleHandle('Page not found') },
        ],
      },
      { path: '*', element: <NotFoundPage />, handle: titleHandle('Page not found') },
    ],
  },
];
