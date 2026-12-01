import ApplicationDetailsClient from "./application-details-client";

export const instant = false;

export default async function ApplicationDetailsPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  return <ApplicationDetailsClient applicationId={applicationId} />;
}
