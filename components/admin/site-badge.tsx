import type { SiteInfo } from "@/config/sites";
import { cn } from "@/lib/utils";

/** Small coloured label naming a donor site. */
export function SiteBadge({
  site,
  className,
}: {
  site: Pick<SiteInfo, "name" | "color">;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        className,
      )}
      style={{ borderColor: site.color, color: site.color }}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: site.color }} />
      {site.name}
    </span>
  );
}
