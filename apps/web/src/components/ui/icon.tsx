import Image from "next/image";

const iconSizes = {
  "annotation-bookmark": 18,
  back: 18,
  bookmark: 18,
  chat: 18,
  close: 18,
  "context-file": 16,
  file: 20,
  left: 18,
  minus: 18,
  panel: 18,
  plus: 18,
  right: 18,
  "save-bookmark": 18,
  search: 18,
  send: 18,
  trash: 17,
};

export function Icon({ name, size = iconSizes[name] }: { name: keyof typeof iconSizes; size?: number }) {
  return (
    <Image
      src={`/reader/${name}.svg`}
      alt=""
      width={size}
      height={size}
      unoptimized
      className={name === "send" ? "shrink-0 dark:brightness-0" : "shrink-0 dark:brightness-0 dark:invert"}
    />
  );
}
