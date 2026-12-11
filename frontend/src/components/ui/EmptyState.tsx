export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-4 py-10 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="max-w-xs text-sm text-muted-ink">{description}</p>}
    </div>
  );
}
