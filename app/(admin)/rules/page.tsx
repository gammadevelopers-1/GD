import type { Metadata } from "next";

import { saveRules } from "@/app/(admin)/rules/actions";
import { PageHeading } from "@/components/admin/page-heading";
import { WrittenPage } from "@/components/admin/written-page";
import { requireViewer } from "@/data/auth";
import { getRuleBook } from "@/data/office";

export const metadata: Metadata = { title: "Rule book" };

export default async function RuleBookPage() {
  const [viewer, book] = await Promise.all([requireViewer(), getRuleBook()]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading title="Rule book" />
      <WrittenPage
        id="rule-book"
        title="Rules for the team"
        doc={book.body}
        savedAt={book.savedAt}
        canChange={viewer.role === "owner"}
        placeholder="Working hours, leaves, how tasks are done, how to talk to clients."
        empty="No rules are written yet."
        save={saveRules}
      />
    </div>
  );
}
