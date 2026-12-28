import { type CSSProperties, useState } from "react";

import { isSmallScreen, useIsSmallScreen } from "./is-small-screen";
import { useShelfPanel } from "./use-shelf-panel";
import { readStoredChatOpen, useSidePanel } from "./use-side-panel";

export type DocumentTool = "Chat" | "Notes";

type ReaderPanelsOptions = {
  opensChat: boolean;
  startsClosedOnSmallScreen: boolean;
};

export function useReaderPanels({ opensChat, startsClosedOnSmallScreen }: ReaderPanelsOptions) {
  const { panelRef: shelfPanelRef, toggleRef: shelfToggleRef, ...shelf } = useShelfPanel();
  const { containerRef, panelRef: chatPanelRef, toggleRef: chatToggleRef, ...chat } = useSidePanel({
    startsOpen: opensChat || readStoredChatOpen(),
    startsClosedOnSmallScreen,
    reservedWidth: shelf.isOpen ? shelf.width : 0,
  });
  const [activeTool, setActiveTool] = useState<DocumentTool>("Chat");
  const isSmallViewport = useIsSmallScreen();
  const isChatCovered = isSmallViewport && shelf.isOpen;
  const isChatShown = chat.isOpen && !isChatCovered;

  function toggleShelf() {
    const isOpeningOnSmallScreen = !shelf.isOpen && isSmallScreen();
    if (isOpeningOnSmallScreen) {
      chat.hide();
    }
    shelf.toggle();
  }

  function toggleChat() {
    const isOpening = !isChatShown;
    if (isOpening && isSmallScreen()) {
      shelf.hide();
    }
    const isAlreadyOpenUnderShelf = isOpening && chat.isOpen;
    if (isAlreadyOpenUnderShelf) {
      return;
    }
    chat.toggle();
  }

  function openTool(tool: DocumentTool) {
    setActiveTool(tool);
    if (!isChatShown) {
      toggleChat();
    }
  }

  function uncoverReader() {
    if (isSmallScreen()) {
      shelf.hide();
      chat.hide();
    }
  }

  const widths = {
    "--reader-panel-width": `${chat.width}px`,
    "--reader-shelf-width": `${shelf.width}px`,
  } as CSSProperties;

  return {
    shelf,
    chat,
    isChatShown,
    isSmallViewport,
    activeTool,
    setActiveTool,
    widths,
    toggleShelf,
    toggleChat,
    openTool,
    uncoverReader,
    containerRef,
    shelfPanelRef,
    shelfToggleRef,
    chatPanelRef,
    chatToggleRef,
  };
}
