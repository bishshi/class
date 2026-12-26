import type { PhotoItem } from "../photo-types";
import aliases from "../image-aliases.json" with { type: "json" };

const sources: Record<string, string> = aliases;

export const wechatImage = (id: number) => {
  const path = `/assets/wechat-archive/wechat-${String(id).padStart(3, "0")}.webp`;
  return sources[path] ?? path;
};

export const wechatPhoto = (id: number, title: string, caption: string): PhotoItem =>
  ({ title, caption, image: wechatImage(id) });
