"use client";

import { useState } from "react";

import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";

import { DemoQuiz } from "./demo-quiz";
import { DemoAnswer, DemoQuestion } from "./demo-reply";
import { SamplePage } from "./sample-page";

type DemoTab = "chat" | "quiz";

const TAB_PREFIX = "demo";
const tabs: TabItem<DemoTab>[] = [
  { id: "chat", label: "Chat" },
  { id: "quiz", label: "Quiz" },
];

export function LectureDemo() {
  const [activeTab, setActiveTab] = useState<DemoTab>("chat");

  return (
    <div className="grid overflow-hidden rounded-tray border border-line bg-surface lg:h-[34rem] lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0 px-4 pt-4 sm:px-10 sm:pt-8 lg:overflow-hidden">
        <SamplePage isHighlighted={activeTab === "chat"} />
      </div>
      <div className="min-w-0 border-line bg-surface-elevated max-lg:border-t lg:border-l">
        <div className="flex h-12 items-center px-4">
          <Tabs
            variant="segmented"
            isCompact
            label="Sample lecture tools"
            idPrefix={TAB_PREFIX}
            tabs={tabs}
            activeTab={activeTab}
            onChange={setActiveTab}
          />
        </div>
        <TabPanel idPrefix={TAB_PREFIX} tab="chat" activeTab={activeTab} className="flex flex-col gap-4 p-4 text-md">
          <DemoQuestion>Why can’t it fire again right away?</DemoQuestion>
          <DemoAnswer page={12}>
            Its sodium channels are inactivated. They can’t reopen until the membrane has repolarised.
          </DemoAnswer>
        </TabPanel>
        <TabPanel idPrefix={TAB_PREFIX} tab="quiz" activeTab={activeTab} className="p-4 text-md">
          <DemoQuiz />
        </TabPanel>
      </div>
    </div>
  );
}
