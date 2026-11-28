import { Fragment, type ReactNode } from "react";

function inline(text: string, keyPrefix: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*)/g;
  const pieces = text.split(pattern).filter((piece) => piece !== "");
  return pieces.map((piece, index) => {
    const key = `${keyPrefix}-${index}`;
    if (piece.startsWith("**") && piece.endsWith("**")) {
      return (
        <strong key={key} className="font-semibold text-zinc-100">
          {piece.slice(2, -2)}
        </strong>
      );
    }
    if (piece.startsWith("`") && piece.endsWith("`")) {
      return (
        <code key={key} className="rounded bg-white/[0.07] px-1 py-0.5 font-mono-ui text-[0.88em] text-mog-300">
          {piece.slice(1, -1)}
        </code>
      );
    }
    const link = piece.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const safe = /^https?:\/\//i.test(link[2]);
      return (
        <a
          key={key}
          href={safe ? link[2] : undefined}
          target="_blank"
          rel="noreferrer noopener"
          className="text-mog-300 underline decoration-mog-500/40 underline-offset-2 hover:text-mog-400"
        >
          {link[1]}
        </a>
      );
    }
    if (piece.startsWith("*") && piece.endsWith("*") && piece.length > 2) {
      return (
        <em key={key} className="text-zinc-400">
          {piece.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={key}>{piece}</Fragment>;
  });
}

export function RichText({ content, className = "" }: { content: string; className?: string }) {
  const sections = content.split(/(```[\s\S]*?```)/g).filter(Boolean);
  return (
    <div className={`space-y-2 ${className}`}>
      {sections.map((section, sectionIndex) => {
        if (section.startsWith("```")) {
          const code = section.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return (
            <pre
              key={`code-${sectionIndex}`}
              className="overflow-x-auto rounded-lg border border-white/[0.07] bg-black/50 p-3 font-mono-ui text-[10.5px] leading-relaxed text-zinc-300"
            >
              <code>{code}</code>
            </pre>
          );
        }
        const lines = section.split("\n");
        const rendered: ReactNode[] = [];
        let list: ReactNode[] = [];
        const flushList = () => {
          if (!list.length) return;
          rendered.push(
            <ul key={`list-${rendered.length}`} className="ml-0.5 space-y-1.5">
              {list}
            </ul>
          );
          list = [];
        };

        lines.forEach((rawLine, lineIndex) => {
          const line = rawLine.trimEnd();
          const key = `${sectionIndex}-${lineIndex}`;
          const bullet = line.match(/^\s*[•\-*]\s+(.*)$/);
          const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
          if (bullet) {
            list.push(
              <li key={key} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-mog-500/80" />
                <span>{inline(bullet[1], key)}</span>
              </li>
            );
            return;
          }
          if (numbered) {
            list.push(
              <li key={key} className="flex gap-2">
                <span className="mt-0.5 font-mono-ui text-[9px] text-mog-400">{numbered[1]}.</span>
                <span>{inline(numbered[2], key)}</span>
              </li>
            );
            return;
          }
          flushList();
          if (!line.trim()) return;
          if (/^#{1,4}\s/.test(line)) {
            rendered.push(
              <p key={key} className="pt-1 font-display text-[12.5px] font-medium text-zinc-100">
                {inline(line.replace(/^#{1,4}\s/, ""), key)}
              </p>
            );
            return;
          }
          if (/^---+$/.test(line.trim())) {
            rendered.push(<div key={key} className="h-px w-full bg-white/[0.07]" />);
            return;
          }
          rendered.push(
            <p key={key} className="leading-[1.72]">
              {inline(line, key)}
            </p>
          );
        });
        flushList();
        return <Fragment key={`section-${sectionIndex}`}>{rendered}</Fragment>;
      })}
    </div>
  );
}
