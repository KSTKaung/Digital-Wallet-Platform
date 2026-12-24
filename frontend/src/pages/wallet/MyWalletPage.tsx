import { WalletDashboard } from './WalletDashboard';

/** My Wallet (`/wallet`, CUSTOMER; documentations/08 §4H.8 B6-Q1): details, limits and freeze. */
export function MyWalletPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-xl font-semibold">My Wallet</h1>
      <WalletDashboard />
    </div>
  );
}
