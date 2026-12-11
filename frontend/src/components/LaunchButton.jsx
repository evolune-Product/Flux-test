import { Rocket } from "lucide-react";
import { Link } from "react-router-dom";

export default function LaunchButton({
  label = "Launch",
  href = "https://www.flasqo.com",
  className = "",
  external = false,
  ...props
}) {
  const isExternal = external || href.startsWith("http");
  const baseClasses = `inline-flex items-center gap-2 rounded-full border border-fq-focus bg-fq-app px-3 py-2 text-[13px] font-semibold text-fq-link shadow-lg transition hover:scale-[1.02] hover:border-fq-focus hover:text-fq-link ${className}`;

  if (isExternal) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={baseClasses}
        {...props}
      >
        <Rocket size={16} />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <Link
      to={href}
      className={baseClasses}
      {...props}
    >
      <Rocket size={16} />
      <span>{label}</span>
    </Link>
  );
}
