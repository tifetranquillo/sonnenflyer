import { WalkReportView } from "@/components/reports/WalkReportView";

export default async function WalkReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WalkReportView walkId={Number(id)} />;
}
