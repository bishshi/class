import type { PhotoTopic } from "./photo-types";
import { bjrzTopic } from "./photo-topics/bjrz";
import { candidTopic } from "./photo-topics/candid";
import { classroomTopic } from "./photo-topics/classroom";
import { eventsTopic } from "./photo-topics/events";
import { graduationDayTopic } from "./photo-topics/graduation-day";

export const galleryIntro = {
  title: "照片墙",
  text: "从课桌边到毕业典礼，选一本相册，慢慢翻。"
};

export const photoTopics: PhotoTopic[] = [
  bjrzTopic,
  classroomTopic,
  eventsTopic,
  graduationDayTopic,
  candidTopic
];
