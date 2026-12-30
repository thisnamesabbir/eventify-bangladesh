import type { TypingUser } from "@/components/chat/use-typing-indicator";

function typingLabel(users: TypingUser[]) {
  if (users.length === 0) return "";
  if (users.length === 1) return `${users[0].name} is typing`;
  if (users.length === 2) return `${users[0].name} and ${users[1].name} are typing`;
  if (users.length === 3) return "3 people are typing";
  return "Several people are typing";
}

export function TypingIndicator({ users, className = "" }: { users: TypingUser[]; className?: string }) {
  if (!users.length) return null;

  return (
    <div className={`inline-flex items-center gap-1.5 text-[9px] text-[var(--muted)] transition-opacity ${className}`} role="status" aria-live="polite">
      <span>{typingLabel(users)}</span>
      <span className="inline-flex items-end gap-0.5" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="typing-dot size-1 rounded-full bg-[var(--accent)]"
            style={{ animationDelay: `${dot * 140}ms` }}
          />
        ))}
      </span>
    </div>
  );
}
