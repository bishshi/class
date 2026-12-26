export interface NewYearMilestone {
  year: string;
  label: string;
  title: string;
  text: string;
  href?: string;
}

export interface NewYearFortune {
  id: string;
  rank: string;
  title: string;
  keyword: string;
  verse: string;
  classEcho: string;
  blessing: string;
}

export interface NewYearPhoto {
  src: string;
  title: string;
  caption: string;
  date?: string;
}

export interface NewYearWish {
  author: string;
  tag: string;
  text: string;
}

export const newYear2027Meta = {
  title: "2027 农历新年专题",
  description:
    "高平一中2024届612班 2027 农历新年（丁未羊年）专题：春节倒计时、班级新春上上签、跨过三年的新年回忆与新春寄语。",
  eyebrow: "2027 LUNAR NEW YEAR SPECIAL · 毕业后的第三个春节",
  heroTitle: "岁序更新，612班依然热气腾腾",
  heroCopy:
    "2021 年冬天我们在礼堂唱过元旦的歌，2024 年夏天从高平一中出发。即将到来的 2027 农历新年，愿散落在不同城市的我们，依然有底气、有热望、有随时能聊起来的老朋友。",
  heroImage: "/assets/article-images/5cd77b95104652d9.webp",
  targetIso: "2027-02-06T00:00:00+08:00",
  graduationDate: "2024-06-08"
};

export const newYearMilestones: NewYearMilestone[] = [
  {
    year: "2021.12.31",
    label: "第一个新年",
    title: "礼堂里的元旦歌咏比赛",
    text: "刚进高一的冬天，大家穿着整齐站在舞台上。那时候对未来还没有太多概念，只觉得台下的掌声很亮。",
    href: "/gallery/events/"
  },
  {
    year: "2022 - 2023",
    label: "备考的冬夜",
    title: "网课、试卷与教室里的灯",
    text: "跨过分班与网课，又一起走进高三的寒冬。晚自习下课后冷风很急，但走廊里总有人还在讨论最后一道题。",
    href: "/timeline/"
  },
  {
    year: "2024 - 2026",
    label: "走向远方",
    title: "从同一间教室去往不同坐标",
    text: "高考与毕业之后，612 班的名字散落在地图的各个角落。有人在适应新城市，有人在准备下一程选择。",
    href: "/map/"
  },
  {
    year: "2027.02.06",
    label: "第三个春节",
    title: "新岁启封，我们仍在彼此的列表里",
    text: "不管 2026 过得忙碌、充实还是偶尔迷茫，翻过这一页，丁未羊年依然值得认真期待。记得常回来看看，也记得常联系。",
    href: "/messages/"
  }
];

export const newYearFortunes: NewYearFortune[] = [
  {
    id: "shunsui",
    rank: "上上签 · 01",
    title: "万事胜意，节奏自洽",
    keyword: "从容",
    verse: "不必追着别人的时钟赶路，属于你的花期和好消息，都在路上慢慢走近。",
    classEcho: "像高三晚自习后那段不用赶时间的步行，风很大，但脚步很稳。",
    blessing: "2027 祝高平一中612班的你：万事胜意，节奏自洽，所有努力都有回响！"
  },
  {
    id: "chongfeng",
    rank: "上上签 · 02",
    title: "故人重逢，一见如故",
    keyword: "重逢",
    verse: "山海再远，总有一顿热气腾腾的饭，能把好久不见的沉默立刻融化。",
    classEcho: "就像离开教室很久以后，群里突然冒出的一句“什么时候回高平聚一下”。",
    blessing: "2027 祝高平一中612班的你：岁岁常相见，老友不散场，随时能约到想见的人！"
  },
  {
    id: "tupo",
    rank: "吉签 · 03",
    title: "关关难过，关关都过",
    keyword: "破局",
    verse: "那些看起来难啃的硬骨头、熬不完的夜，最后都会变成你履历里最稳的底气。",
    classEcho: "别忘了，连百日誓师和高考那么大的阵仗，我们都一起扛过来了。",
    blessing: "2027 祝高平一中612班的你：考试全过、项目全顺、面试必成，关关难过关关过！"
  },
  {
    id: "zizai",
    rank: "上上签 · 04",
    title: "睡个好觉，胃口常开",
    keyword: "安康",
    verse: "新的一年不用事事满分，先照顾好作息和心情，身体轻快，日子才亮堂。",
    classEcho: "比任何排名都重要的是，每天都能像考完最后一科那天一样轻松。",
    blessing: "2027 祝高平一中612班的你：吃得香、睡得沉、少焦虑、多开心，平安健康！"
  },
  {
    id: "linggan",
    rank: "吉签 · 05",
    title: "灵感满格，热爱有光",
    keyword: "热爱",
    verse: "保持一点对世界的好奇心，去学新技能、看新风景，把普通日子过出意思。",
    classEcho: "就像当年操场晚会挥动荧光棒的夜晚，生活里总要留一点发光的时刻。",
    blessing: "2027 祝高平一中612班的你：眼里有光，手里有热爱，每天都有值得记录的小确幸！"
  },
  {
    id: "fengshou",
    rank: "上上签 · 06",
    title: "钱包鼓鼓，好运连连",
    keyword: "丰收",
    verse: "付出过心力的地方都有回报，不管是奖学金、实习津贴还是意外的小惊喜。",
    classEcho: "下次 612 班聚会的时候，底气十足地抢着买单吧！",
    blessing: "2027 祝高平一中612班的你：财源滚滚、好运常驻，想要的都能靠自己拿下！"
  },
  {
    id: "xingtu",
    rank: "吉签 · 07",
    title: "山海广阔，尽兴奔赴",
    keyword: "远行",
    verse: "去没去过的城市走走，见不同的人，听不同的故事，世界比试卷大得多。",
    classEcho: "班旗举起的方向，从来都不只停在操场的跑道上。",
    blessing: "2027 祝高平一中612班的你：步履不停，山海广阔，去往所有你想去的地方！"
  },
  {
    id: "wenxin",
    rank: "上上签 · 08",
    title: "岁末回望，皆是温柔",
    keyword: "温柔",
    verse: "愿你依然保有善意与真诚，也能被身边的人和事稳稳接住。",
    classEcho: "一中 612 班永远是你可以回头看看的后盾与坐标。",
    blessing: "2027 祝高平一中612班的你：被世界温柔以待，永远有人惦记，永远热气腾腾！"
  }
];

export const newYearGallery: NewYearPhoto[] = [
  {
    src: "/assets/article-images/ee96910b9c930cfa.webp",
    title: "2021 元旦歌咏",
    caption: "高中第一个跨年，站在舞台上把歌唱给彼此听。",
    date: "2021-12-31"
  },
  {
    src: "/assets/article-images/5cd77b95104652d9.webp",
    title: "操场晚会灯火",
    caption: "夜色和欢呼一起亮起来的时候，最像过节。",
  },
  {
    src: "/assets/article-images/d00da673abc63995.webp",
    title: "挥动的荧光棒",
    caption: "人群里的一片光海，后来成了共同的暗号。",
  },
  {
    src: "/assets/article-images/618ce12e3615eb73.webp",
    title: "山脚下的大合照",
    caption: "一起走过很远的路，站在镜头前笑得很整齐。",
  },
  {
    src: "/assets/article-images/24d43b3869036a9c.webp",
    title: "红色班服与气球",
    caption: "热闹的颜色，永远让人想起盛夏和出发。",
    date: "2024-06-06"
  },
  {
    src: "/assets/article-images/8a3b0c106f2dbe82.webp",
    title: "夕阳里的教室",
    caption: "所有远行的故事，都是从这间教室开始的。",
  }
];

export const initialNewYearWishes: NewYearWish[] = [
  {
    author: "写给 612 班",
    tag: "2027 · 新春",
    text: "新的一年，愿大家在各自的学校和城市里都顺顺利利，放假回高平的时候，别忘了再约一张新合照。"
  },
  {
    author: "给正在赶路的你",
    tag: "2027 · Flag",
    text: "少一点内耗，多一点行动；把今年没来得及去的地方、没敢尝试的事，在 2027 一件件勾掉。"
  },
  {
    author: "致我们的青春存档",
    tag: "2027 · 记忆",
    text: "无论过去多少年，只要打开这个网站，612 班的灯就还亮着。"
  }
];
