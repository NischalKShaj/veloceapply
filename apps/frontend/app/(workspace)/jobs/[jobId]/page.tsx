import JobDetailsClient from "./job-details-client";

export const instant = false;

export default async function JobDetailsPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <JobDetailsClient jobId={jobId} />;
}
