import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import EmptyState from "@/components/common/empty-state";

/** Shown for any unknown address, so the user always has a way back. */
export default function NotFound() {
  return (
    <div className="glass rounded-2xl my-6">
      <EmptyState
        icon={<FileQuestion className="size-5" />}
        title="Page not found"
        description="The address may be mistyped, or the page has moved. Use the links below to continue."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/" className={buttonVariants()}>
              Go to Dashboard
            </Link>
            <Link href="/records" className={buttonVariants({ variant: "outline" })}>
              Search records
            </Link>
          </div>
        }
      />
    </div>
  );
}
