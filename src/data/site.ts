export const site = {
  name: "高平一中612班",
  shortName: "612班",
  className: "高平一中612班",
  cohort: "2024届",
  url: "https://www.2024612.xyz/",
  title: "毕业后，我们依然在场",
  subtitle:
    "把散落在相册、聊天记录和心里的瞬间放回同一个地方。这里先留给高中的三年，也留给一年后的我们。",
  description:
    "高平一中2024届612班纪念网站，收录三年时间线、班级照片、青春刊物和同学近况，保存我们共同走过的高中时光。",
  anniversary: "2024.06 - 2026.06 · 毕业周年纪念",
  heroImage: "/assets/article-images/8a3b0c106f2dbe82.webp",
  footer: "高平一中612班纪念网站"
};

export const contactLinks = [
  {
    label: "邮箱",
    href: "mailto:class@biss.click",
    icon: "envelope"
  },
  {
    label: "GitHub",
    href: "https://github.com/bishshi/class",
    icon: "github"
  },
  {
    label: "微信公众号",
    href: "https://pic.biss.click/image/44a5e576-5cf3-4752-bae2-70d74619324f.webp",
    icon: "weixin",
    qrImage: "https://pic.biss.click/image/44a5e576-5cf3-4752-bae2-70d74619324f.webp"
  }
];

export const navItems = [
  { label: "首页", href: "/", icon: "house" },
  { label: "三年时间线", href: "/timeline/", icon: "timeline" },
  { label: "照片墙", href: "/gallery/", icon: "images" },
  { label: "青春刊物", href: "/articles/", icon: "book-open" },
  { label: "如今的我们", href: "/people/", icon: "user-group" },
  { label: "班级地图", href: "/map/", icon: "map-location-dot" },
  { label: "综合试卷", href: "/exam/", icon: "file-pen" },
  { label: "留言墙", href: "/messages/", icon: "comments" },
  { label: "搜索", href: "/search/", icon: "magnifying-glass", iconOnly: true }
];

const leavingCampusDate = "2024-06-08";
const millisecondsPerDay = 24 * 60 * 60 * 1000;

const getDaysSince = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  const start = Date.UTC(year, month - 1, day);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  return Math.max(0, Math.floor((today - start) / millisecondsPerDay));
};

export const stats = [
  { value: "1095+", label: "一起经过的高中日子" },
  { value: String(getDaysSince(leavingCampusDate)), label: "离开校园后的日子", daysSinceDate: leavingCampusDate },
  { value: "∞", label: "还会被想起的瞬间" }
];
