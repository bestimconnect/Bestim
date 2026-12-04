import { useTranslation } from 'react-i18next';

import { DeleteConfirm } from '@/components/DeleteConfirm';
import { purgeAccount } from '@/lib/purgeAccount';
import { useSession } from '@/lib/session';

// "Delete it for good" from the restore screen: type the word first, like every other delete (BUG-028). Ends signed out.
export default function PurgeAccount() {
  const { t } = useTranslation();
  const userId = useSession()?.user.id;
  return (
    <DeleteConfirm
      header={t('restore.purge.header')}
      title={t('restore.purge.title')}
      body={t('restore.purge.body')}
      keep={t('restore.purge.keep')}
      error={t('restore.purge.error')}
      confirmLabel={t('feedback.deleteAccount.confirmLabel')}
      word={t('feedback.deleteAccount.word')}
      exportable={false}
      onDelete={async () => { if (userId) await purgeAccount(userId); }}
    />
  );
}
