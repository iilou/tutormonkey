"use client";

import { ChevronDown, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Menu } from "@/components/ui/menu";
import { ConfirmModal } from "@/components/ui/modal";
import { TabPanel, Tabs } from "@/components/ui/tabs";

import { GallerySection } from "./gallery-section";

const tabs = [
  { id: "chat", label: "Chat" },
  { id: "annotations", label: "Annotations", badge: 3 },
] as const;

type TabId = (typeof tabs)[number]["id"];

const models = ["qwen-3:4b", "gpt-oss:20b", "claude-sonnet"];

export function InteractiveGallery() {
  const [activeTab, setActiveTab] = useState<TabId>("chat");
  const [model, setModel] = useState(models[0]);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  return (
    <>
      <GallerySection number="05" title="Tabs">
        <div className="max-w-md">
          <Tabs
            label="Document tools"
            idPrefix="gallery"
            tabs={[...tabs]}
            activeTab={activeTab}
            onChange={setActiveTab}
          />
          <TabPanel idPrefix="gallery" tab="chat" activeTab={activeTab} className="py-4">
            Chat panel content.
          </TabPanel>
          <TabPanel idPrefix="gallery" tab="annotations" activeTab={activeTab} className="py-4">
            Annotations panel content.
          </TabPanel>
        </div>
      </GallerySection>

      <GallerySection number="06" title="Menu and modal">
        <div className="flex flex-wrap items-center gap-3">
          <Menu
            triggerLabel={`Model: ${model}`}
            trigger={
              <>
                {model}
                <ChevronDown />
              </>
            }
            items={models.map((option) => ({
              label: option,
              checked: option === model,
              onSelect: () => setModel(option),
            }))}
          />
          <Button variant="secondary" onClick={() => setIsConfirmOpen(true)}>
            <Trash2 />
            Delete document
          </Button>
          <ConfirmModal
            open={isConfirmOpen}
            title="Delete document?"
            message="The document, its chats and its annotations are removed. This cannot be undone."
            confirmLabel="Delete"
            onConfirm={() => setIsConfirmOpen(false)}
            onCancel={() => setIsConfirmOpen(false)}
          />
        </div>
      </GallerySection>
    </>
  );
}
