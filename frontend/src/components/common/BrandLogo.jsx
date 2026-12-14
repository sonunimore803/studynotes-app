import { Link } from "react-router-dom";

export function BrandLogo({
  size = "md",
  showText = true,
  to = "/",
  brandName = "StudyNotes",
  domainLabel = "studynotes.space",
  sessionLabel = "SESSION 2026-27",
}) {
  const sizes = {
    sm: "h-9 w-9",
    md: "h-11 w-11",
    lg: "h-14 w-14",
    xl: "h-20 w-20",
  };

  const content = (
    <div className="inline-flex items-center gap-3 group min-w-0">
      <div
        className={`${sizes[size] || sizes.md} shrink-0 rounded-full ring-1 ring-[#D4AF37]/60 shadow-gold overflow-hidden bg-[#0B0A08] transition-transform duration-200 group-hover:scale-[1.03]`}
      >
        <img
          src="/logo.png"
          alt="StudyNotes Emblem"
          className="h-full w-full object-cover"
        />
      </div>
      {showText && (
        <div className="leading-tight min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="font-display font-bold tracking-wide text-[#E6C25A] text-base sm:text-lg truncate">
              {brandName}
            </span>
          </div>
          <div className="text-[11px] font-medium text-[#A8A29E] truncate">
            {domainLabel}
          </div>
          {sessionLabel && (
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D4AF37]/90 mt-0.5 truncate">
              {sessionLabel}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (!to) return content;
  return <Link to={to}>{content}</Link>;
}
