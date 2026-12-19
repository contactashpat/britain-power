/**
 * The small print for a card: where its figures come from and what they
 * leave out. Folded away so the dashboard fits one screen, one click from view.
 */
export function About({ children, label = "About these figures" }: { children: React.ReactNode; label?: string }) {
  return (
    <details className="about">
      <summary>{label}</summary>
      <p className="note">{children}</p>
    </details>
  );
}
