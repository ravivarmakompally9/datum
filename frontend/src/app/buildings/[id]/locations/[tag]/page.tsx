import { Suspense } from "react";
import { HistoryView } from "@/components/history-view";
import { Loading } from "@/components/ui";

export default function LocationPage({ params }: PageProps<"/buildings/[id]/locations/[tag]">) {
  return (
    <Suspense fallback={<Loading label="Loading crack history" />}>
      <HistoryView params={params} />
    </Suspense>
  );
}
