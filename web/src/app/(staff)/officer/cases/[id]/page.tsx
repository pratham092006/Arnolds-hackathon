import { redirect } from "next/navigation";

/** Keep email and teammate links working after consolidating the officer route groups. */
export default async function CaseLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/officer/case/${encodeURIComponent(id)}`);
}
