import { BookOpen } from "lucide-react";

export default function DocsButton({
  label = "Docs",
  href = "https://docs.flasqo.com",
  className = "",
  ...props
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 rounded-full border border-fq-line bg-fq-panel px-3 py-2 text-[13px] font-medium text-fq-text shadow-lg transition hover:border-fq-focus hover:text-fq-link ${className}`}
      {...props}
    >
      <BookOpen size={16} />
      <span>{label}</span>
    </a>
  );
}
