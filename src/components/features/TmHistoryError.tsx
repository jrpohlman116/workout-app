import Card from '../ui/Card';
import Button from '../ui/Button';

/** Shown instead of loads when the training max history didn't load. */
export default function TmHistoryError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="p-5 space-y-3">
      <p className="text-sm text-gray-900 dark:text-gray-100" role="alert">
        Couldn’t load your training max history, so your weights aren’t shown. Check your connection and try again.
      </p>
      <Button fullWidth variant="tertiary" onClick={onRetry}>Try again</Button>
    </Card>
  );
}
