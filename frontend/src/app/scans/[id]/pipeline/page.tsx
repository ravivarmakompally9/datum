import { Suspense } from "react";
import { PipelineView } from "@/components/pipeline-view";
import { Loading } from "@/components/ui";

export default function PipelinePage({ params }: PageProps<"/scans/[id]/pipeline">) {
  return (
    <Suspense fallback={<Loading label="Loading the measurement steps" />}>
      <PipelineView params={params} />
    </Suspense>
  );
}
