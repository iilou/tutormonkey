"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";

import { cn } from "@/utils/cn";

import chatDark from "./images/chat-dark.webp";
import chatLight from "./images/chat-light.webp";
import pageTwo from "./images/lecture-page-2.webp";
import pageThree from "./images/lecture-page-3.webp";
import styles from "./lecture-scene.module.css";
import { type Light, lightAt } from "./light-at";

const subscribe = () => () => {};
const readLocalLight = () => lightAt(new Date().getHours());
const readServerLight = (): Light => "day";

export function LectureScene() {
  const light = useSyncExternalStore(subscribe, readLocalLight, readServerLight);

  return (
    <div role="img" aria-label="A lecture page with a chat about it" data-light={light} className={styles.scene}>
      <Image src={pageTwo} alt="" unoptimized loading="eager" className={cn(styles.paper, styles.backPaper)} />
      <Image src={pageThree} alt="" unoptimized loading="eager" className={cn(styles.paper, styles.frontPaper)} />
      <div className={cn(styles.tint, styles.dawn)} />
      <div className={cn(styles.tint, styles.dusk)} />
      <div className={cn(styles.tint, styles.night)} />
      <div className={styles.windowShadow} />
      <div className={styles.chat}>
        <Image src={chatDark} alt="" unoptimized className="w-full [.light_&]:hidden" />
        <Image src={chatLight} alt="" unoptimized className="hidden w-full [.light_&]:block" />
      </div>
    </div>
  );
}
