import { useEffect } from 'react';
import { Link } from 'react-router';
import { getKycStatus } from '../../api/kyc';
import { useLoad } from '../../components/dataHooks';
import { InfoNotice } from '../../components/ErrorNotice';
import { KycRequiredNotice } from '../../components/KycRequiredNotice';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { KYC_STATUS_NOTICES } from './walletText';

const fetchStatus = (signal: AbortSignal) => getKycStatus(signal);

/**
 * The Overview while there is no wallet (B13-Q3): what the KYC application needs next, from
 * `GET /kyc/status`, read again on window focus (D7). The approval itself is announced by the
 * decision notices; until the status is known, or if it cannot be read, the generic notice.
 * Once the status says the wallet exists, `onWalletCreated` reads the wallet again: the Overview's
 * wallet read is not repeated on focus while there is none.
 */
export function KycStatusNotice({ onWalletCreated }: { onWalletCreated: () => void }) {
  const { load } = useLoad(fetchStatus);
  const data = load.kind === 'loaded' ? load.data : undefined;
  useEffect(() => {
    if (data?.status === 'APPROVED' && data.walletCreated) {
      onWalletCreated();
    }
  }, [data, onWalletCreated]);
  const status = load.kind === 'loaded' ? load.data.status : undefined;
  const notice = status === undefined ? undefined : KYC_STATUS_NOTICES[status];
  if (!notice) {
    return <KycRequiredNotice />;
  }
  return (
    <InfoNotice>
      <p className="font-medium">{notice.message}</p>
      <p className="mt-1 text-sm">
        {notice.detail}{' '}
        <Link to="/kyc" className={LINK_CLASSES}>
          {notice.link}
        </Link>
      </p>
    </InfoNotice>
  );
}
