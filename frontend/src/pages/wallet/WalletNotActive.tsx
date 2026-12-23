import { Link } from 'react-router';
import { Notice } from '../../components/Notice';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { notActiveExplanation } from './walletText';

/**
 * For a wallet that is not active: why no money can move, and a way back. It replaces the steps of
 * Deposit, Withdrawal and Transfer (UI only: the server still decides, `409 WALLET_FROZEN`).
 */
export function WalletNotActive({ status }: { status: string | undefined }) {
  const explanation = notActiveExplanation(status);
  if (explanation === null) {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{explanation}</p>
      <p>
        <Link to="/wallet" className={LINK_CLASSES}>
          Back to your wallet
        </Link>
      </p>
    </Notice>
  );
}
