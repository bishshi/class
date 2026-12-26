import type { PhotoItem } from "../photo-types";
import aliases from "../image-aliases.json" with { type: "json" };

const sources: Record<string, string> = aliases;

export const wechatPhoto = (id: number, title: string, caption: string): PhotoItem => {
  const path = `/assets/wechat-archive/wechat-${String(id).padStart(3, "0")}.webp`;
  return { title, caption, image: sources[path] ?? path };
};
