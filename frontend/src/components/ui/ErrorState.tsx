export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="ui-alert ui-alert-error flex flex-wrap items-center justify-between gap-2">
      <p role="alert" className="flex-1 font-medium">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ui-button min-h-8 px-2.5 py-1 text-xs"
        >
          Retry
        </button>
      )}
    </div>
  );
}
