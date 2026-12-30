import React from "react";
import {
  BadgeCheck,
  BookOpen,
  Camera,
  CreditCard,
  FileCheck,
  FileText,
  Home,
  IdCard,
  Landmark,
  PenTool,
  PlusCircle,
  Wallet,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  landmark: Landmark,
  wallet: Wallet,
  "id-card": IdCard,
  "book-open": BookOpen,
  "credit-card": CreditCard,
  "plus-circle": PlusCircle,
  camera: Camera,
  home: Home,
  "file-text": FileText,
  "file-check": FileCheck,
  "badge-check": BadgeCheck,
  "pen-tool": PenTool,
};

export function ServiceIcon({
  iconKey,
  className = "w-7 h-7",
}: {
  iconKey: string;
  className?: string;
}) {
  const Icon = ICON_MAP[iconKey] ?? Landmark;
  return <Icon className={className} aria-hidden="true" />;
}
