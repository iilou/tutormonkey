import { type CSSProperties, useState } from "react";

import { isSmallScreen, useIsSmallScreen } from "./is-small-screen";
import { useShelfPanel } from "./use-shelf-panel";
import { readStoredChatOpen, useSidePanel } from "./use-side-panel";

export type DocumentTool = "Chat" | "Notes";

const TOOL_STORAGE_KEY = "tutormonkey:document-tool";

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
  const [activeTool, setActiveTool] = useState<DocumentTool>(() => (opensChat ? "Chat" : readStoredTool()));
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

  function changeTool(tool: DocumentTool) {
    setActiveTool(tool);
    window.sessionStorage.setItem(TOOL_STORAGE_KEY, tool);
  }

  function openTool(tool: DocumentTool) {
    changeTool(tool);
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

  function closeCoveringPanels() {
    if (isSmallScreen()) {
      shelf.hide();
      chat.close();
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
    activeTool,
    changeTool,
    widths,
    toggleShelf,
    toggleChat,
    openTool,
    uncoverReader,
    closeCoveringPanels,
    containerRef,
    shelfPanelRef,
    shelfToggleRef,
    chatPanelRef,
    chatToggleRef,
  };
}

function readStoredTool(): DocumentTool {
  return window.sessionStorage.getItem(TOOL_STORAGE_KEY) === "Notes" ? "Notes" : "Chat";
}
