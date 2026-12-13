import { lazy, Suspense } from "react";
import { CircleNotchIcon } from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const TicketDetail = lazy(() => import("@/pages/app/TicketDetail"));

/** The work item over the board, as Azure DevOps opens a card: the same form as the full page, in a dialog. */
export function WorkItemDialog({ ticketId, onClose }: { ticketId?: string; onClose: () => void }) {
  return (
    <Dialog open={!!ticketId} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="block h-[calc(100dvh-2rem)] max-w-[1320px] gap-0 bg-card p-0">
        <DialogTitle className="sr-only">Work item</DialogTitle>
        <Suspense fallback={<div className="flex items-center justify-center py-24 text-muted-foreground"><CircleNotchIcon className="mr-2 h-5 w-5 animate-spin" />Carregando...</div>}>
          {ticketId && <TicketDetail key={ticketId} ticketId={ticketId} onClose={onClose} />}
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
