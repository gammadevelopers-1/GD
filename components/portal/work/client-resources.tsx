"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search } from "lucide-react";

import { PageHeading } from "@/components/admin/page-heading";
import { SharedFiles } from "@/components/clients/shared-files";
import { Input } from "@/components/ui/input";
import type { ClientFile } from "@/lib/clients/files";

const SEARCH_FROM = 6;

export function ClientResources({
  projectId,
  files,
  me,
}: {
  projectId: string;
  files: ClientFile[];
  me: string;
}) {
  const router = useRouter();
  const [words, setWords] = useState("");
  const wanted = words.trim().toLowerCase();
  const shown = files.filter((file) =>
    `${file.title} ${file.name} ${file.addedByName}`
      .toLowerCase()
      .includes(wanted),
  );

  return (
    <SharedFiles
      projectId={projectId}
      files={shown}
      me={me}
      team={false}
      runs={false}
      canAdd
      empty={
        wanted
          ? "Nothing matches your search."
          : "Upload one, or drop files anywhere on this page. The team sees them right away."
      }
      heading={(upload) => (
        <>
          <PageHeading title="Resources" action={upload} />
          {files.length >= SEARCH_FROM ? (
            <div className="relative mb-3 sm:max-w-xs">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                type="search"
                aria-label="Search files"
                placeholder="Search files"
                value={words}
                onChange={(event) => setWords(event.target.value)}
                className="h-10 pl-8 md:h-8"
              />
            </div>
          ) : null}
        </>
      )}
      onChanged={() => router.refresh()}
      className="min-h-[60dvh]"
    />
  );
}
