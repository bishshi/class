export const timelineIntro = {
  title: "从进入高中，到我们毕业",
  text: "从军训时的第一次集合，到毕业典礼上最后一次合影。"
};

export interface TimelineMoment {
  grade: 1 | 2 | 3;
  photo?: { id: number; alt: string };
  date: string;
  title: string;
  text: string;
  href?: string;
}

export const timeline: TimelineMoment[] = [
  {
    grade: 1,
    date: "2021年8月",
    photo: { id: 368, alt: "操场上的军训合影" },
    title: "进入高中",
    text: "2021年8月，我们进入高中，举行军训等活动。"
  },
  {
    grade: 1,
    date: "2021年12月31日",
    photo: { id: 176, alt: "元旦歌咏比赛的舞台" },
    title: "元旦歌咏比赛",
    text: "2021年12月31日进行元旦歌咏比赛。"
  },
  {
    grade: 1,
    date: "2022年1月",
    title: "文理分科、分班",
    text: "2022年1月，进行文理分科、分班。"
  },
  {
    grade: 1,
    date: "2022年6月7日",
    title: "部分同学《将进酒》朗诵比赛",
    text: "陈昕楠、王雪婧、张帆、王琳柯、谭宇辉等同学参加《将进酒》朗诵比赛。"
  },
  {
    grade: 1,
    date: "2022年7月8日",
    title: "高一下期末考试表彰",
    text: "因为成绩不错，牛坤霖老师组织班级内表彰，同时准备了节目。"
  },
  {
    grade: 2,
    date: "2022年11月18日",
    title: "网课时代",
    href: "/articles/2022_11_18/",
    text: "因为一些原因，开启了三个月的网课时代。"
  },
  {
    grade: 2,
    date: "2023年7月6日",
    title: "高二升高三活动",
    text: "牛坤霖老师举办了一场最大的活动，各位同学积极参与。"
  },
  {
    grade: 3,
    date: "2023年8月",
    title: "升入高三",
    text: "2023年8月，我们正式升入高三。"
  },
  {
    grade: 3,
    date: "2024年2月",
    title: "最短寒假",
    text: "高中最后一个寒假，也是最短的一个。"
  },
  {
    grade: 3,
    date: "2024年2月28日",
    photo: { id: 181, alt: "高考倒计时一百天揭牌" },
    title: "百日誓师",
    text: "距离高考还有最后一百天！！！"
  },
  {
    grade: 3,
    date: "2024年6月6日",
    photo: { id: 145, alt: "穿红色班服、手持气球的同学们" },
    title: "高考壮行",
    text: "2024年6月6日，我们为高考壮行。"
  },
  {
    grade: 3,
    date: "2024年6月7、8日",
    title: "高考",
    text: "2024年6月7日、8日，我们走进高考考场。"
  },
  {
    grade: 3,
    date: "2024年6月9日",
    photo: { id: 81, alt: "毕业典礼上的师生合影" },
    title: "毕业典礼",
    text: "我们毕业了！"
  }
];
