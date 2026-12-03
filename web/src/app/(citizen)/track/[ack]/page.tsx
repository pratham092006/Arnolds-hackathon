import { Suspense } from "react";
import { CaseTracker } from "./CaseTracker";

export default function CasePage() {
  return (
    <Suspense>
      <CaseTracker />
    </Suspense>
  );
}
