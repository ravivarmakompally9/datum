import { Suspense } from "react";
import { Crack3DView } from "@/components/crack-3d/crack-3d-view";
import { Loading } from "@/components/ui";

export default function Crack3DPage({ params, searchParams }: PageProps<"/buildings/[id]/locations/[tag]/3d">) {
  return (
    <Suspense fallback={<Loading label="Building the 3D wall" />}>
      <Crack3DView params={params} searchParams={searchParams} />
    </Suspense>
  );
}
