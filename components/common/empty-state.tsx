import { InboxIcon } from "lucide-react";

export default function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="size-11 rounded-md bg-secondary flex items-center justify-center text-muted-foreground mb-3">
        {icon ?? <InboxIcon className="size-5" />}
      </div>
      <p className="font-medium text-sm">{title}</p>
      {description && (
        <p className="text-sm text-muted-foreground mt-1 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
