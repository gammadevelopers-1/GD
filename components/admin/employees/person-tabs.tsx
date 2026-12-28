"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type PersonTab = {
  key: string;
  label: string;
  content: React.ReactNode;
};

export function PersonTabs({
  path,
  tab,
  tabs,
}: {
  path: string;
  tab: string;
  tabs: PersonTab[];
}) {
  return (
    <Tabs
      // A new link to another tab opens that tab.
      key={tab}
      defaultValue={tab}
      onValueChange={(next) =>
        window.history.replaceState(null, "", `${path}?tab=${next}`)
      }
      className="flex-col gap-5"
    >
      <TabsList
        aria-label="Employee"
        className="bg-secondary group-data-horizontal/tabs:h-10 md:group-data-horizontal/tabs:h-9"
      >
        {tabs.map(({ key, label }) => (
          <TabsTrigger key={key} value={key} className="px-3">
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(({ key, content }) => (
        // Stays in the page, so typed words are kept when the tab changes.
        <TabsContent
          key={key}
          value={key}
          forceMount
          className="data-[state=inactive]:hidden"
        >
          {content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
