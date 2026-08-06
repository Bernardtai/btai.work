export type CrewChatContextProps = {
  title: string;
  crewId?: string;
  description?: string;
  ariaLabel: string;
};

export function CrewChatContext({
  title,
  crewId,
  description,
  ariaLabel,
}: CrewChatContextProps) {
  return (
    <aside className="ref-chat-context" aria-label={ariaLabel}>
      <strong>{title}</strong>
      {crewId ? <span>{crewId}</span> : null}
      {description ? <p>{description}</p> : null}
    </aside>
  );
}
