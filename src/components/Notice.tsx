export function Notice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  if (!message) return null;
  return <div className="notice" role="status">{message}<button aria-label="Dismiss message" onClick={onDismiss}>×</button></div>;
}
