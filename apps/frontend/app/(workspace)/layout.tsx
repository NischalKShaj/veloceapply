import WorkspaceLayout from "@/components/workspace-layout";
import type { ReactNode } from "react";

export const instant = false;

export default function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <WorkspaceLayout>{children}</WorkspaceLayout>;
}
