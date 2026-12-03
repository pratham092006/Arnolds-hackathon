import { Suspense } from "react";
import { ReportFlow } from "./ReportFlow";

export const metadata = { title: "Report cyber crime · Cyber Suraksha 2.0" };

export default function ReportPage() {
  return (
    <Suspense>
      <ReportFlow />
    </Suspense>
  );
}
