import { Suspense } from "react";
import { ScanView } from "@/components/scan-view";
import { Loading } from "@/components/ui";

export default function ScanPage({ params }: PageProps<"/scans/[id]">) {
  return (
    <Suspense fallback={<Loading label="Loading scan" />}>
      <ScanView params={params} />
    </Suspense>
  );
}
