import { Suspense } from "react";
import { NewScan } from "@/components/new-scan";
import { Loading } from "@/components/ui";

export default function ScanPage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewScan />
    </Suspense>
  );
}
