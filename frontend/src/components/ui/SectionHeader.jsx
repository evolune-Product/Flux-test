import React from "react";

/**
 * Standard page / section title + optional subtitle.
 *
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   className?: string,
 *   titleClassName?: string,
 *   subtitleClassName?: string
 * }} props
 */
export function SectionHeader({
  title,
  subtitle,
  className = "",
  titleClassName = "",
  subtitleClassName = "",
}) {
  return (
    <div className={className}>
      <h2 className={`text-[13px] font-semibold text-fq-text ${titleClassName}`}>
        {title}
      </h2>
      {subtitle && (
        <p className={`text-[13px] text-fq-muted mt-0.5 ${subtitleClassName}`}>
          {subtitle}
        </p>
      )}
    </div>
  );
}
