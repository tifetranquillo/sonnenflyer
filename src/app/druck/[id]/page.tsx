import { notFound } from "next/navigation";
import { PrintReport } from "@/components/reports/PrintReport";
import { walkReport } from "@/lib/reports/detail";

/**
 * Die Druckvorlage, die `/api/walks/[id]/pdf` in einem Headless-Browser
 * öffnet. Sie liegt außerhalb der Tab-Leiste und hat kein App-Chrome.
 */
export default async function PrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const report = walkReport(Number(id));
  if (!report) notFound();

  return <PrintReport report={report} />;
}
