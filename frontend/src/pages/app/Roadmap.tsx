import { useEffect, useMemo, useState } from "react";
import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { Link } from "react-router-dom";
import { api, Ticket } from "@/lib/api";

const WINDOW_DAYS = 42;

export default function Roadmap() {
  const [items, setItems] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const windowStart = useMemo(() => startOfDay(new Date()), []);

  useEffect(() => {
    api
      .roadmap()
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  const days = Array.from({ length: WINDOW_DAYS }, (_, index) => addDays(windowStart, index));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Roadmap</h1>
        <p className="text-sm text-muted-foreground">
          A six-week delivery view based on each work item&apos;s planned start and due date.
        </p>
      </header>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="grid grid-cols-[minmax(220px,1fr)_minmax(680px,3fr)] border-b bg-muted/30 px-4 py-3 text-xs font-medium text-muted-foreground">
          <span>Work item</span>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${WINDOW_DAYS}, minmax(0, 1fr))` }}>
            {days.map((day, index) => (
              <span key={day.toISOString()} className={index % 7 === 0 ? "col-span-7" : "hidden"}>
                {format(day, "MMM d")}
              </span>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Loading roadmap…</p>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-medium">Nothing scheduled yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a start or due date from a work item&apos;s Planning tab.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const plannedStart = startOfDay(new Date(item.startDate || item.dueDate!));
            const plannedEnd = startOfDay(new Date(item.dueDate || item.startDate!));
            const rawStart = differenceInCalendarDays(plannedStart, windowStart);
            const rawEnd = differenceInCalendarDays(plannedEnd, windowStart);
            const start = Math.max(0, Math.min(WINDOW_DAYS - 1, rawStart));
            const end = Math.max(start, Math.min(WINDOW_DAYS - 1, rawEnd));
            const outsideWindow = rawEnd < 0 || rawStart >= WINDOW_DAYS;

            return (
              <div
                key={item.id}
                className="grid min-h-14 grid-cols-[minmax(220px,1fr)_minmax(680px,3fr)] border-b px-4 py-2 last:border-0"
              >
                <Link to={`/app/tickets/${item.id}`} className="min-w-0 self-center pr-4 hover:underline">
                  <p className="truncate text-sm font-medium">{item.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.project?.name || "No project"} · {item.status?.name || "Unassigned"}
                  </p>
                </Link>
                <div
                  className="relative grid rounded bg-muted/20"
                  style={{ gridTemplateColumns: `repeat(${WINDOW_DAYS}, minmax(0, 1fr))` }}
                >
                  {days.map((day) => (
                    <span key={day.toISOString()} className="border-l border-border/40 first:border-0" />
                  ))}
                  {!outsideWindow && (
                    <div
                      className="z-10 my-2 rounded-full bg-primary/80 px-2 text-xs leading-6 text-primary-foreground shadow-sm"
                      style={{ gridColumn: `${start + 1} / ${end + 2}`, gridRow: 1 }}
                      title={`${format(plannedStart, "MMM d")} – ${format(plannedEnd, "MMM d")}`}
                    >
                      <span className="block truncate">{item.title}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
