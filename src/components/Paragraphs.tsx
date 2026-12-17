/**
 * Rules text as paragraphs with a gap between them. Text with blank lines between paragraphs
 * (items, whose tables keep one row per line) splits on those; spell text has one paragraph per line.
 * A class like `first-letter:…` on the wrapper reaches the first paragraph's first letter.
 */
export function Paragraphs({ text, className = '' }: { text: string; className?: string }) {
  const paras = text.split(/\n\s*\n/.test(text) ? /\n\s*\n/ : /\n/).map(p => p.trim()).filter(Boolean)
  return (
    <div className={`space-y-2 ${className}`}>
      {paras.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
    </div>
  )
}
