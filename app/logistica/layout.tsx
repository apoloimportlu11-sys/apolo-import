"use client";

import { usePathname } from "next/navigation";
import LogisticsShell from "@/components/logistica/LogisticsShell";
import { isLogisticsPublicPath } from "@/lib/staff-surfaces";

export default function LogisticaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  if (isLogisticsPublicPath(pathname)) {
    return <>{children}</>;
  }

  return <LogisticsShell>{children}</LogisticsShell>;
}
