import { Suspense } from "react";
import { BuildingView } from "@/components/building-view";
import { Loading } from "@/components/ui";

export default function BuildingPage({ params }: PageProps<"/buildings/[id]">) {
  return (
    <Suspense fallback={<Loading label="Loading building" />}>
      <BuildingView params={params} />
    </Suspense>
  );
}
